'use strict';

const base = JSON.parse(document.querySelector('#baseline').textContent);
const el = (id) => document.getElementById(id);
if (!getComputedStyle(document.documentElement).getPropertyValue('--page').trim()) {
    throw new Error('The map workbench stylesheet did not load.');
}
const map = el('map');
const mini = el('overview');
const sectionNames = { '01': '海岸', '02': '塔入口', '03': '上涨区', '04': '塔中段', '05': '塔顶' };
const realmNames = { coast: '海岸', reality: '现实', illusion: '幻觉' };
const names = { grey: '灰石', green: '苔绿石', blue: '蓝色方块', red: '红色方块', orange: '橙色平台' };
const objectNames = { platform: '移动平台', float: '潮汐浮木', checkpoint: '存档点', coin: '金币', flood: '涨水存档点', hazard: '摆动陷阱', gate: '入口', finish: '终点', spawn: '出生点', trigger: '触发器' };
const paletteColors = { grey: '#72868c', green: '#6c8876', blue: '#579fc8', red: '#bc686d', orange: '#d29a61' };
const platformStyles = {
    grey: ['灰石 · 通用', 'both'], green: ['苔绿石 · 通用', 'both'],
    blue: ['蓝色 · 现实', 'reality'], red: ['红色 · 幻觉', 'illusion'],
    orange: ['橙色 · 幻觉常态', 'illusion'],
};
const tools = [ ['select', '选择', '↖', 'V'], ['paint', '加方块', '▧', 'B'], ['erase', '删方块', '⊟', 'E'],
    ['sample', '取样', '⊙', 'I'], ['platform', '移动平台', '↔', 'M'], ['removePlatform', '删移动平台', '⊖', 'X'],
    ['checkpoint', '存档点', '◇', 'C'], ['coin', '加金币', '◉', 'G'] ];
const storeKey = `shoreless-map-edits-${base.source.sha256}`;
const contract = 'shoreless-map-edits';
const sourceTiles = new Map();
const sourceObjects = new Map();
const images = new Map();
const initial = () => ({ cells: {}, objects: {}, notes: '' });
const clone = (value) => JSON.parse(JSON.stringify(value));
const sourceKey = (section, realm, layer, x, y) => `${section}/${realm}/${layer}/${x}/${y}`;
const objectKey = (section, realm, id) => `${section}/${realm}/${id}`;

function label(type, text, className) {
    const node = document.createElement(type);
    node.textContent = text;
    if (className) node.className = className;
    return node;
}

for (const [section, data] of Object.entries(base.sections)) {
    for (const [realm, view] of Object.entries(data.views)) {
        for (const [layer, layerData] of Object.entries(view.layers)) {
            for (const [x, y, guid] of layerData.cells) sourceTiles.set(sourceKey(section, realm, layer, x, y), guid);
        }
        for (const object of view.objects) sourceObjects.set(objectKey(section, realm, object.id), object);
    }
}
for (const [path, url] of Object.entries(base.textures)) {
    const img = new Image();
    img.addEventListener('load', queueRender);
    img.src = url;
    images.set(path, img);
}

let edits = initial();
let section = '01';
let realm = 'coast';
let tool = 'select';
let brush = 'grey';
let sampled = null;
let camera = { x: 0, y: 0, scale: 15 };
let selected = null;
let hover = null;
let routeStart = null;
let routeEnd = null;
let routeSettings = { width: 3, height: 1, speed: 3.5, scope: 'both', material: '' };
let placement = null;
let drag = null;
let spaceHeld = false;
let queued = false;
let undo = [];
let redo = [];

const view = () => base.sections[section].views[realm];
const bounds = () => base.sections[section].bounds;
const otherRealm = () => realm === 'reality' ? 'illusion' : 'reality';
const within = (x, y, region = bounds()) => x >= region[0] && y >= region[1] && x < region[2] && y < region[3];
const nearEqual = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < .01;
const unit = (n) => Math.round(n * 100) / 100;
const selectedObject = () => selected && objects().find((item) => item.id === selected);
const elementVisible = (id) => el(id).checked;

function notice(message, error = false) {
    el('mapStatus').textContent = message;
    el('mapStatus').dataset.error = String(error);
}

function save() {
    try {
        localStorage.setItem(storeKey, JSON.stringify(edits));
        el('draftStatus').textContent = '草稿保存在此浏览器';
    } catch {
        el('draftStatus').textContent = '请导出以保存草稿';
    }
}

function updateSummary() {
    const cells = Object.keys(edits.cells).length;
    const objects = Object.keys(edits.objects).length;
    el('counts').textContent = `${cells} 个格子 · ${objects} 个物件改动`;
    el('undo').disabled = !undo.length;
    el('redo').disabled = !redo.length;
}

function changed(before, rebuild = false) {
    if (JSON.stringify(before) !== JSON.stringify(edits)) {
        undo.push(before);
        if (undo.length > 70) undo.shift();
        redo = [];
        save();
    }
    updateSummary();
    if (rebuild) renderInspector();
    queueRender();
}

function history(back) {
    const from = back ? undo : redo;
    const to = back ? redo : undo;
    if (!from.length) return;
    to.push(edits);
    edits = from.pop();
    el('notes').value = edits.notes;
    save();
    updateSummary();
    renderInspector();
    queueRender();
    notice(back ? '已撤销' : '已重做');
}

function sourceEntry(sectionId, scope, layer, x, y, after) {
    const dest = base.sections[sectionId].views[scope];
    const mapLayer = dest.layers[layer];
    const key = sourceKey(sectionId, scope, layer, x, y);
    const before = sourceTiles.get(key) || null;
    return { section: sectionId, realm: scope, layer, tilemapId: mapLayer.id, tilemapPath: mapLayer.path,
        cell: [x, y, 0], worldCell: [dest.origin[0] + x, dest.origin[1] + y, 0], before, after };
}

function layerChoice() {
    if (sampled) return sampled.layer;
    return brush === 'blue' || brush === 'red' ? brush : 'terrain';
}

function isOrangeBrush() {
    return sampled ? base.materials[sampled.guid].path.includes('/ember/terrain_stone/') : brush === 'orange';
}

function realmTile(guid, scope, layer = 'terrain') {
    return guid && scope === 'illusion' && layer === 'terrain' ? base.emberMaterials[guid] || guid : guid;
}

function destinationRealms(layer) {
    if (layer === 'blue') return ['reality'];
    if (layer === 'red') return ['illusion'];
    if (isOrangeBrush()) return ['illusion'];
    if (realm === 'coast' || el('paintScope').value === 'current') return [realm];
    return ['reality', 'illusion'];
}

function currentTile(sectionId, scope, layer, x, y, draft = edits) {
    const key = sourceKey(sectionId, scope, layer, x, y);
    return draft.cells[key] ? draft.cells[key].after : sourceTiles.get(key) || null;
}

function setCell(scope, layer, x, y, after) {
    const key = sourceKey(section, scope, layer, x, y);
    const entry = sourceEntry(section, scope, layer, x, y, after);
    if (entry.before === entry.after) delete edits.cells[key];
    else edits.cells[key] = entry;
}

function drawTile(x, y) {
    if (!within(x, y)) return;
    if (tool === 'erase') {
        const key = `${x}/${y}`;
        if (drag.erased.has(key)) return;
        drag.erased.add(key);
        const target = tileAt(x, y);
        if (!target) return;
        const partner = realm !== 'coast' && target.layer === 'terrain' ? otherRealm() : null;
        if (partner && currentTile(section, partner, 'terrain', x, y)) setCell(partner, 'terrain', x, y, null);
        setCell(realm, target.layer, x, y, null);
        queueRender();
        return;
    }
    const layer = layerChoice();
    const after = sampled?.guid || base.palette[brush];
    for (const r of destinationRealms(layer)) {
        if (!base.sections[section].views[r]?.layers[layer]) continue;
        setCell(r, layer, x, y, realmTile(after, r, layer));
    }
    queueRender();
}

function drawStroke(start, end) {
    let [x, y] = start;
    const [xEnd, yEnd] = end;
    const dx = Math.abs(xEnd - x);
    const dy = -Math.abs(yEnd - y);
    const sx = x < xEnd ? 1 : -1;
    const sy = y < yEnd ? 1 : -1;
    let error = dx + dy;
    for (;;) {
        drawTile(x, y);
        if (x === xEnd && y === yEnd) break;
        const twice = 2 * error;
        if (twice >= dy) { error += dy; x += sx; }
        if (twice <= dx) { error += dx; y += sy; }
    }
}

function tileAt(x, y) {
    const layers = realm === 'coast' ? ['terrain'] : [realm === 'reality' ? 'blue' : 'red', 'terrain'];
    for (const layer of layers) {
        const guid = currentTile(section, realm, layer, x, y);
        if (guid) return { guid, layer };
    }
    return null;
}

function objects(sectionId = section, scope = realm) {
    const original = base.sections[sectionId].views[scope].objects;
    const moved = original.flatMap(object => {
        const edit = edits.objects[objectKey(sectionId, scope, object.id)];
        return edit?.op === 'remove' ? [] : [edit?.after || object];
    });
    return moved.concat(Object.values(edits.objects).filter(edit => edit.section === sectionId && edit.realm === scope && edit.op === 'add').map(edit => edit.after));
}

function recordObject(realmId, object, after) {
    const key = objectKey(section, realmId, object.id);
    const original = sourceObjects.get(key) || null;
    if ((!original && !after) || JSON.stringify(original) === JSON.stringify(after)) {
        delete edits.objects[key];
        return;
    }
    const dest = base.sections[section].views[realmId];
    const world = (at) => at.map((n, i) => unit(n + dest.origin[i]));
    edits.objects[key] = { op: original ? (after ? 'update' : 'remove') : 'add', section, realm: realmId,
        root: dest.root, id: object.id, before: original, after,
        ...(after && { worldAt: world(after.at), ...(after.to && { worldDestination: world(after.to) }) }) };
}

function addObject(kind, at, to = null) {
    const before = clone(edits);
    const material = routeSettings.material;
    const styleRealm = kind === 'platform' ? platformStyles[material][1] : 'both';
    const scopes = realm === 'coast' ? ['coast'] : styleRealm !== 'both' ? [styleRealm] :
        routeSettings.scope === 'both' ? ['reality', 'illusion'] : [realm];
    const id = `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let warn = '';
    for (const r of scopes) {
        const object = { id, name: objectNames[kind], kind, at, editable: true };
        if (kind === 'platform') Object.assign(object, { to, width: routeSettings.width, height: routeSettings.height,
            speed: routeSettings.speed, material, tileGuid: realmTile(base.palette[material], r, ['blue', 'red'].includes(material) ? material : 'terrain') });
        if (kind === 'checkpoint') Object.assign(object, { action: r === 'coast' ? 6 : 4, stage: r === 'coast' ? 0 : Number(section) - 2 });
        if (kind === 'coin') Object.assign(object, { value: 1, sprite: base.coin });
        recordObject(r, object, object);
        if (kind === 'checkpoint' && !supportAt(at, r)) warn = ' · 该处脚下可能没有地板，请核对';
    }
    routeStart = routeEnd = null;
    tool = kind === 'coin' ? 'coin' : 'select';
    if (!scopes.includes(realm)) realm = scopes[0];
    selected = kind === 'coin' ? null : id;
    refresh();
    changed(before);
    notice(`已添加${objectNames[kind]}${warn}`);
}

function supportAt(at, r) {
    const x = Math.floor(at[0]);
    const y = Math.round(at[1]) - 1;
    return Object.keys(base.sections[section].views[r].layers).some(layer => {
        const key = sourceKey(section, r, layer, x, y);
        return !!(edits.cells[key] ? edits.cells[key].after : sourceTiles.get(key));
    });
}

function applyPosition(point) {
    const object = selectedObject();
    if (!object?.editable || !placement) return;
    const before = clone(edits);
    const after = { ...object, [placement]: point };
    if (after.to && nearEqual(after.to, after.at)) { notice('终点需与起点不同', true); return; }
    recordObject(realm, object, after);
    placement = null;
    changed(before, true);
    refreshTip();
    notice('已更新物件坐标');
}

function renderNav() {
    el('sections').replaceChildren(...Object.keys(base.sections).map(id => {
        const button = label('button', '', 'section-btn');
        button.append(label('span', id), label('strong', sectionNames[id]));
        button.setAttribute('aria-current', String(id === section));
        button.addEventListener('click', () => switchView(id, id === '01' ? 'coast' : (realm === 'coast' ? 'reality' : realm), true));
        return button;
    }));
    el('mapTitle').textContent = `${section}  ${sectionNames[section]}`;
    el('mapSubtitle').textContent = section === '01' ? '第一关' : '塔内区域';
    const modes = section === '01' ? ['coast'] : ['reality', 'illusion'];
    el('modes').hidden = modes.length === 1;
    el('modes').replaceChildren(...modes.map(mode => {
        const button = label('button', realmNames[mode]);
        button.dataset.mode = mode;
        button.setAttribute('aria-pressed', String(mode === realm));
        button.addEventListener('click', () => switchView(section, mode, false));
        return button;
    }));
    el('ghostLabel').hidden = realm === 'coast';
    el('mapinfo').textContent = `Unity 区域原点 (${view().origin.join(', ')}) · Y 向上`;
}

function field(title, input) {
    const node = label('label', title, 'field');
    node.append(input);
    return node;
}

function number(title, value, min, max, step, callback) {
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', value, min, max, step });
    input.addEventListener('change', () => {
        if (!input.checkValidity() || input.value === '') { input.value = value; return; }
        if (callback(input.valueAsNumber) === false) input.value = value;
    });
    return field(title, input);
}

function chooseScope() {
    const input = document.createElement('select');
    for (const [value, text] of [['both', '现实和幻觉'], ['current', '仅当前形态']]) input.add(new Option(text, value));
    input.value = routeSettings.scope;
    input.addEventListener('change', () => routeSettings.scope = input.value);
    return field('放置范围', input);
}

function renderInspector() {
    el('tools').replaceChildren(...tools.map(([key, text, icon, binding]) => {
        const button = label('button', '');
        button.append(label('span', icon, 'tool-icon'), label('span', text), label('kbd', binding));
        button.setAttribute('aria-pressed', String(tool === key));
        button.addEventListener('click', () => setTool(key));
        return button;
    }));
    el('palette').replaceChildren(...Object.entries(names).map(([key, name]) => {
        const button = label('button', '');
        const swatch = label('span', '', 'swatch');
        const path = base.materials[base.palette[key]].texture;
        swatch.style.backgroundColor = paletteColors[key];
        if (path) swatch.style.backgroundImage = `url("${base.textures[path]}")`;
        button.append(swatch, label('span', name));
        button.disabled = realm === 'coast' && (key === 'blue' || key === 'red' || key === 'orange');
        button.setAttribute('aria-pressed', String(!sampled && key === brush));
        button.addEventListener('click', () => {
            brush = key;
            sampled = null;
            const useRealm = key === 'blue' ? 'reality' : key === 'red' || key === 'orange' ? 'illusion' : realm;
            if (useRealm !== realm) switchView(section, useRealm, false);
            setTool(tool === 'erase' ? 'erase' : 'paint');
        });
        return button;
    }));
    const layer = layerChoice();
    el('brushInfo').textContent = tool === 'erase' ? '直接擦除点中的方块。两边重合的常态地块一起删除。' : sampled ? `已取样：${base.materials[sampled.guid].name}` :
        layer === 'blue' ? '蓝色方块只出现在现实地图。' :
        layer === 'red' ? '红色方块只出现在幻觉地图。' :
        brush === 'orange' ? '幻觉地图的常态地板，使用普通石地板图层。' : '常态地板在幻觉地图自动换成橙褐砖。';
    el('scopeLabel').hidden = tool === 'erase' || realm === 'coast' || layer !== 'terrain' || isOrangeBrush();
    const object = selectedObject();
    const panel = el('properties');
    const fields = el('propertyFields');
    panel.hidden = !object && !['platform', 'checkpoint', 'coin'].includes(tool);
    fields.replaceChildren();
    if (panel.hidden) return;
    if (!object) {
        el('propertiesTitle').textContent = `新${objectNames[tool]}`;
        if (tool === 'platform') {
            if (!routeEnd) {
                fields.append(label('p', routeStart ? `起点 (${routeStart.join(', ')}) · 请点选终点` : '在地图上依次点选起点和终点。', 'muted'));
                return;
            }
            fields.append(label('p', `范围 (${routeStart.join(', ')}) → (${routeEnd.join(', ')})`, 'muted'));
            const palette = document.createElement('select');
            palette.add(new Option('请选择平台颜色', ''));
            for (const [key, [text, scope]] of Object.entries(platformStyles))
                if (realm !== 'coast' || scope === 'both') palette.add(new Option(text, key));
            palette.value = routeSettings.material;
            palette.addEventListener('change', () => { routeSettings.material = palette.value; renderInspector(); });
            fields.append(field('平台颜色与形态', palette));
            if (realm !== 'coast' && platformStyles[routeSettings.material]?.[1] === 'both') fields.append(chooseScope());
            const grid = label('div', '', 'form-grid');
            grid.append(number('宽度 / 格', routeSettings.width, 1, 12, 1, value => routeSettings.width = value),
                number('高度 / 格', routeSettings.height, 1, 5, 1, value => routeSettings.height = value),
                number('速度 / 格每秒', routeSettings.speed, .25, 20, 'any', value => routeSettings.speed = value));
            fields.append(grid);
            const actions = label('div', '', 'property-btns');
            const confirm = label('button', '添加此平台', 'primary');
            confirm.disabled = !routeSettings.material;
            confirm.addEventListener('click', () => addObject('platform', routeStart, routeEnd));
            actions.append(confirm);
            fields.append(actions);
        }
        else if (realm !== 'coast') fields.append(chooseScope());
        return;
    }
    el('propertiesTitle').textContent = object.name;
    fields.append(label('p', `${objectNames[object.kind]} · (${object.at.map(unit).join(', ')})`, 'muted'));
    if (!object.editable) { fields.append(label('p', '现有机关 · 仅供定位', 'muted')); return; }
    const patch = (key, value) => {
        const before = clone(edits);
        const after = { ...object, [key]: value };
        if (!within(...after.at) || (after.to && (!within(...after.to) || nearEqual(after.at, after.to)))) {
            notice('坐标需在区域内，移动平台的起终点不能重合', true);
            return false;
        }
        recordObject(realm, object, after);
        changed(before, true);
        return true;
    };
    const grid = label('div', '', 'form-grid');
    const region = bounds();
    for (const [key, title] of [['at', object.kind === 'platform' ? '起点' : '位置'], ['to', '终点']]) {
        if (!object[key]) continue;
        for (let i = 0; i < 2; i++) grid.append(number(`${title} ${'XY'[i]}`, object[key][i], region[i], region[i + 2], 'any', value => {
            const point = object[key].slice();
            point[i] = value;
            return patch(key, point);
        }));
    }
    if (object.kind === 'platform') {
        grid.append(number('速度 / 格每秒', object.speed, .25, 20, 'any', value => patch('speed', value)));
        if (!object.cells) grid.append(number('宽度 / 格', object.width, 1, 12, 1, value => patch('width', value)),
            number('高度 / 格', object.height, 1, 5, 1, value => patch('height', value)));
    }
    const buttons = label('div', '', 'property-btns');
    for (const [key, title] of [['at', object.kind === 'platform' ? '点选起点' : '点选位置'], ['to', '点选终点']]) {
        if (!object[key]) continue;
        const button = label('button', title);
        button.addEventListener('click', () => { placement = key; refreshTip(); map.focus(); });
        buttons.append(button);
    }
    const remove = label('button', '删除', 'danger');
    remove.addEventListener('click', removeSelected);
    buttons.append(remove);
    fields.append(grid, buttons);
}

function removeSelected() {
    const object = selectedObject();
    if (!object?.editable) return;
    removeObject(object);
}

function removeObject(object) {
    const before = clone(edits);
    recordObject(realm, object, null);
    selected = null;
    placement = null;
    changed(before, true);
    refreshTip();
    notice(`已删除${objectNames[object.kind]} · 可撤销`);
}

function refreshTip() {
    const instructions = {
        select: '点击物件查看参数 · 滚轮缩放 · 空格 / 中键拖动画布',
        paint: '单击或拖动刷入所选方块 · 空格 / 中键拖动画布',
        erase: '单击或拖动擦除 · 现实与幻觉重合的常态地块会一起删除',
        sample: '点击现有方块吸取它的材质与图层',
        platform: routeEnd ? '移动范围已定 · 在右侧选颜色，再点击「添加此平台」' : routeStart ? '点击设置移动平台终点' : '先点击设置移动平台起点',
        removePlatform: '点击移动平台本体删除 · Ctrl+Z 撤销',
        checkpoint: '点击地面上方一格放置存档点，标记会落在脚边',
        coin: '点击格子放置金币 · 可在右侧选择所属形态',
    };
    el('instruction').textContent = placement ? `点击设置${placement === 'to' ? '终点' : '位置'} · Esc 取消` : instructions[tool];
    el('cancelRoute').hidden = !routeStart && !placement;
}

function refresh() {
    renderNav();
    renderInspector();
    refreshTip();
    updateSummary();
    queueRender();
}

function switchView(newSection, newRealm, changeCamera) {
    section = newSection;
    realm = newRealm;
    selected = routeStart = routeEnd = placement = null;
    hover = null;
    if (sampled || (brush === 'blue' && realm !== 'reality') || (['red', 'orange'].includes(brush) && realm !== 'illusion')) {
        sampled = null;
        brush = 'grey';
    }
    if (changeCamera) fit(false);
    refresh();
    notice('');
}

function setTool(next) {
    tool = next;
    selected = routeStart = routeEnd = placement = null;
    renderInspector();
    refreshTip();
    queueRender();
}

function fit(all = true) {
    const [x0, y0, x1, y1] = bounds();
    const initialCoast = !all && section === '01';
    const width = initialCoast ? Math.min(48, x1 - x0) : x1 - x0;
    const height = Math.max(18, y1 - y0);
    camera = { x: x0 + width / 2, y: (y0 + y1) / 2,
        scale: Math.max(3, Math.min(32, (map.clientWidth - 42) / width, (map.clientHeight - 48) / height)) };
    queueRender();
}

function project(x, y) {
    return [(x - camera.x) * camera.scale + map.clientWidth / 2,
        (camera.y - y) * camera.scale + map.clientHeight / 2];
}

function unproject(px, py) {
    return [(px - map.clientWidth / 2) / camera.scale + camera.x,
        camera.y - (py - map.clientHeight / 2) / camera.scale];
}

function zoomAt(x, y, factor) {
    const before = unproject(x, y);
    camera.scale = Math.max(3, Math.min(96, camera.scale * factor));
    const after = unproject(x, y);
    camera.x += before[0] - after[0];
    camera.y += before[1] - after[1];
    queueRender();
}

function queueRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
}

function context(canvas) {
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingEnabled = false;
    return ctx;
}

function tileColor(layer) {
    return layer === 'red' ? paletteColors.red : layer === 'blue' ? paletteColors.blue : '#83988a';
}

function renderedCells(sectionId, scope, layer, visit) {
    const data = base.sections[sectionId].views[scope].layers[layer];
    if (!data) return;
    for (const [x, y, original] of data.cells) {
        const entry = edits.cells[sourceKey(sectionId, scope, layer, x, y)];
        if (!entry) visit(x, y, original, false);
        else if (entry.after) visit(x, y, entry.after, true);
    }
    for (const entry of Object.values(edits.cells)) {
        if (entry.section === sectionId && entry.realm === scope && entry.layer === layer && !entry.before && entry.after)
            visit(entry.cell[0], entry.cell[1], entry.after, true);
    }
}

function render() {
    const width = map.clientWidth;
    const height = map.clientHeight;
    if (!width || !height) return;
    const ctx = context(map);
    const scale = camera.scale;
    const [left, top] = unproject(0, 0);
    const [right, bottom] = unproject(width, height);
    const gradient = ctx.createLinearGradient(0, 0, width / 3, height);
    gradient.addColorStop(0, realm === 'illusion' ? '#271c22' : '#15282e');
    gradient.addColorStop(1, '#111b1f');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    const decor = elementVisible('context');
    const backdrop = images.get(base.scenery[realm === 'coast' ? 'coast' : 'tower']);
    if (backdrop?.naturalWidth && decor) {
        ctx.globalAlpha = realm === 'coast' ? .24 : .20;
        const imageWidth = Math.max(width, height / backdrop.height * backdrop.width);
        ctx.drawImage(backdrop, (width - imageWidth) / 2, 0, imageWidth, height);
        ctx.globalAlpha = 1;
    }
    const [x0, y0, x1, y1] = bounds();
    const [zoneX, zoneY] = project(x0, y1);
    ctx.strokeStyle = '#a5b8b53d';
    ctx.strokeRect(zoneX, zoneY, (x1 - x0) * scale, (y1 - y0) * scale);
    if (elementVisible('grid')) {
        const step = scale < 8 ? 5 : 1;
        ctx.lineWidth = 1;
        ctx.font = '10px Consolas, monospace';
        for (let x = Math.floor(Math.max(left, x0) / step) * step; x <= Math.min(right, x1); x += step) {
            const [px] = project(x, 0);
            ctx.strokeStyle = x % 5 ? '#a7beb212' : '#a7beb232';
            ctx.beginPath(); ctx.moveTo(px, Math.max(0, zoneY)); ctx.lineTo(px, Math.min(height, zoneY + (y1 - y0) * scale)); ctx.stroke();
            if (x % 5 === 0) { ctx.fillStyle = '#91a8a3'; ctx.fillText(x, px + 3, height - 8); }
        }
        for (let y = Math.floor(Math.max(bottom, y0) / step) * step; y <= Math.min(top, y1); y += step) {
            const [, py] = project(0, y);
            ctx.strokeStyle = y % 5 ? '#a7beb212' : '#a7beb232';
            ctx.beginPath(); ctx.moveTo(Math.max(0, zoneX), py); ctx.lineTo(Math.min(width, zoneX + (x1 - x0) * scale), py); ctx.stroke();
            if (y % 5 === 0) { ctx.fillStyle = '#91a8a3'; ctx.fillText(y, 5, py - 4); }
        }
    }
    const tile = (x, y, guid, altered, layer = 'terrain', sx = 1, sy = 1, prop = false) => {
        if (x < left - 4 || x > right + 2 || y < bottom - 5 || y > top + 2) return;
        const image = images.get(base.materials[guid]?.texture);
        const tileW = prop && image?.naturalWidth ? Math.max(.5, Math.min(5, image.naturalWidth / 32)) : sx;
        const tileH = prop && image?.naturalHeight ? Math.max(.5, Math.min(5, image.naturalHeight / 32)) : sy;
        const [px, py] = project(x + (sx - tileW) / 2, y + tileH);
        if (image?.naturalWidth) ctx.drawImage(image, px, py, tileW * scale + .4, tileH * scale + .4);
        else { ctx.fillStyle = tileColor(layer); ctx.fillRect(px, py, tileW * scale, tileH * scale); }
        if (altered) { ctx.strokeStyle = '#c5eca7'; ctx.strokeRect(px + 1, py + 1, scale - 2, scale - 2); }
    };
    if (decor) {
        ctx.globalAlpha = .58;
        for (const [x, y, guid] of view().context) tile(x, y, guid, false, 'terrain', 1, 1, true);
        ctx.globalAlpha = 1;
    }
    if (realm !== 'coast' && elementVisible('ghost')) {
        const otherLayer = realm === 'reality' ? 'red' : 'blue';
        ctx.globalAlpha = .38;
        renderedCells(section, otherRealm(), otherLayer, (x, y, guid) => tile(x, y, guid, false, otherLayer));
        ctx.globalAlpha = 1;
    }
    for (const layer of ['terrain', 'blue', 'red']) renderedCells(section, realm, layer, (x, y, guid, change) => tile(x, y, guid, change, layer));
    for (const edit of Object.values(edits.cells)) {
        if (edit.section !== section || edit.realm !== realm || edit.after) continue;
        const [px, py] = project(edit.cell[0], edit.cell[1] + 1);
        ctx.strokeStyle = '#e597878c';
        ctx.strokeRect(px + 1, py + 1, scale - 2, scale - 2);
    }
    const guide = (from, to) => {
        const [ax, ay] = project(...from);
        const [bx, by] = project(...to);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#d8c38bcc';
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeRect(bx - 3, by - 3, 6, 6);
        ctx.lineWidth = 1;
    };
    const colors = { checkpoint: '#c7e89e', coin: '#f6d077', flood: '#77d8d7', gate: '#d0b781', finish: '#e5cc8a', hazard: '#d89b8d', spawn: '#80c9ea', platform: '#e3c789', float: '#caa481' };
    for (const obj of objects()) {
        const [x, y] = obj.at;
        const [px, py] = project(x, y);
        const active = obj.id === selected;
        const color = colors[obj.kind] || '#95b9bf';
        if (obj.kind === 'platform' || obj.kind === 'float') {
            if (obj.to && (elementVisible('routes') || active)) guide(obj.at, obj.to);
            if (obj.cells?.length) {
                const [sx, sy] = obj.scale;
                for (const [dx, dy, guid] of obj.cells) tile(x + dx * sx, y + dy * sy, guid, active, 'terrain', sx, sy);
            } else {
                for (let dx = 0; dx < (obj.width || 3); dx++)
                    for (let dy = 0; dy < (obj.height || 1); dy++) tile(x + dx, y + dy, obj.tileGuid || base.palette.grey, active, obj.material);
                ctx.strokeStyle = color;
                ctx.strokeRect(px, py - (obj.height || 1) * scale, (obj.width || 3) * scale, (obj.height || 1) * scale);
            }
        } else if (obj.kind === 'coin') {
            const size = Math.max(10, scale * .72);
            const image = images.get(base.coin);
            ctx.fillStyle = '#c4913d';
            ctx.beginPath(); ctx.arc(px, py, size / 2, 0, Math.PI * 2); ctx.fill();
            if (image?.naturalWidth) ctx.drawImage(image, px - size / 2, py - size / 2, size, size);
            if (active) { ctx.strokeStyle = color; ctx.strokeRect(px - size / 2 - 2, py - size / 2 - 2, size + 4, size + 4); }
        } else {
            const glyph = { checkpoint: '◇', flood: '◈', gate: '⇥', finish: '⚑', hazard: '×', spawn: '▷' }[obj.kind] || '·';
            ctx.fillStyle = '#101b20'; ctx.fillRect(px - 8, py - 19, 16, 16);
            ctx.strokeStyle = active ? '#e6f9c5' : `${color}88`; ctx.strokeRect(px - 8, py - 19, 16, 16);
            ctx.textAlign = 'center'; ctx.fillStyle = color; ctx.font = '15px Segoe UI'; ctx.fillText(glyph, px, py - 6);
            ctx.textAlign = 'left';
        }
        if (active || (scale > 13 && ['checkpoint', 'flood', 'spawn', 'gate', 'finish'].includes(obj.kind))) {
            ctx.fillStyle = color; ctx.font = '11px "Microsoft YaHei", sans-serif';
            ctx.fillText(active ? obj.name : objectNames[obj.kind], px + 11, py - 8);
        }
    }
    if (hover && within(...hover.cell)) {
        const [x, y] = hover.cell;
        const [px, py] = project(x, y + 1);
        ctx.fillStyle = tool === 'erase' ? '#efaa8b3e' : '#b4e6ae29';
        ctx.strokeStyle = tool === 'erase' ? '#eba991' : '#c2eaab';
        ctx.fillRect(px, py, scale, scale);
        ctx.strokeRect(px + .5, py + .5, scale - 1, scale - 1);
        if (routeStart && !routeEnd) guide(routeStart, hover.cell);
    }
    if (routeStart && routeEnd) guide(routeStart, routeEnd);
    el('zoomLevel').textContent = `${Math.round(scale / 16 * 100)}%`;
    renderOverview();
}

function overviewGeometry() {
    const [x0, y0, x1, y1] = bounds();
    const scale = Math.min((mini.clientWidth - 10) / (x1 - x0), (mini.clientHeight - 10) / (y1 - y0));
    return { scale, x: (mini.clientWidth - (x1 - x0) * scale) / 2 - x0 * scale,
        y: (mini.clientHeight - (y1 - y0) * scale) / 2 + y1 * scale };
}

function renderOverview() {
    if (!mini.clientWidth || !mini.clientHeight) return;
    const ctx = context(mini);
    const g = overviewGeometry();
    ctx.clearRect(0, 0, mini.clientWidth, mini.clientHeight);
    for (const layer of Object.keys(view().layers)) {
        ctx.fillStyle = tileColor(layer);
        renderedCells(section, realm, layer, (x, y) => ctx.fillRect(g.x + x * g.scale, g.y - (y + 1) * g.scale, g.scale + .2, g.scale + .2));
    }
    for (const obj of objects().filter(o => ['checkpoint', 'flood'].includes(o.kind))) {
        ctx.fillStyle = '#d1eca0';
        ctx.fillRect(g.x + obj.at[0] * g.scale - 1, g.y - obj.at[1] * g.scale - 2, 3, 3);
    }
    const [left, top] = unproject(0, 0);
    ctx.strokeStyle = '#bddca6';
    ctx.strokeRect(g.x + left * g.scale, g.y - top * g.scale,
        map.clientWidth / camera.scale * g.scale, map.clientHeight / camera.scale * g.scale);
}

function pointer(event) {
    const rect = map.getBoundingClientRect();
    const screen = [event.clientX - rect.left, event.clientY - rect.top];
    const world = unproject(...screen);
    return { screen, world, cell: world.map(Math.floor) };
}

function hitObject(point, kind = '') {
    return objects().slice().reverse().find(object => {
        if (kind && object.kind !== kind) return false;
        const [x, y] = object.at;
        const [px, py] = project(x, y);
        if (object.kind === 'platform' || object.kind === 'float') {
            if (object.cells?.length) return object.cells.some(([dx, dy]) => {
                const [sx, sy] = object.scale;
                return point.world[0] >= x + dx * sx && point.world[0] < x + (dx + 1) * sx &&
                    point.world[1] >= y + dy * sy && point.world[1] < y + (dy + 1) * sy;
            });
            return point.world[0] >= x && point.world[0] < x + (object.width || 3) && point.world[1] >= y && point.world[1] < y + (object.height || 1);
        }
        const tolerance = object.kind === 'coin' ? Math.max(8, camera.scale / 2) : 13;
        return Math.abs(point.screen[0] - px) < tolerance && (object.kind === 'coin' ? Math.abs(point.screen[1] - py) < tolerance :
            point.screen[1] >= py - 24 && point.screen[1] < py + 6);
    });
}

map.addEventListener('pointerdown', event => {
    map.focus({ preventScroll: true });
    const point = pointer(event);
    if (event.button === 1 || event.button === 2 || spaceHeld) {
        event.preventDefault();
        map.setPointerCapture(event.pointerId);
        drag = { mode: 'pan', start: point.screen, x: camera.x, y: camera.y };
        map.style.cursor = 'grabbing';
        return;
    }
    if (event.button !== 0) return;
    const [x, y] = point.cell;
    if (placement && within(x, y)) {
        const kind = selectedObject().kind;
        applyPosition(kind === 'coin' ? [x + .5, y + .5] : kind === 'checkpoint' ? [x + .5, y] : [x, y]);
    } else if (tool === 'select') {
        selected = hitObject(point)?.id || null;
        renderInspector();
        queueRender();
    } else if (tool === 'removePlatform') {
        const target = hitObject(point, 'platform');
        if (target?.editable) removeObject(target);
        else notice('请点选可编辑的移动平台本体', true);
    } else if (!within(x, y)) {
        notice('这里在该区域的可编辑范围之外', true);
    } else if (tool === 'paint' || tool === 'erase') {
        map.setPointerCapture(event.pointerId);
        drag = { mode: 'stroke', before: clone(edits), cell: [x, y], erased: new Set() };
        drawTile(x, y);
    } else if (tool === 'sample') {
        sampled = tileAt(x, y);
        if (sampled) setTool('paint');
        else notice('该格没有可取样的方块', true);
    } else if (tool === 'checkpoint') {
        addObject('checkpoint', [x + .5, y]);
    } else if (tool === 'coin') {
        addObject('coin', [x + .5, y + .5]);
    } else if (routeEnd) {
        notice('请在右侧选择颜色并添加，或先取消当前路线');
    } else if (!routeStart) {
        routeStart = [x, y];
        routeSettings.material = '';
        refreshTip();
        renderInspector();
        queueRender();
    } else if (nearEqual(routeStart, [x, y])) {
        notice('终点需与起点不同', true);
    } else {
        routeEnd = [x, y];
        renderInspector();
        refreshTip();
        queueRender();
    }
});

map.addEventListener('pointermove', event => {
    const point = pointer(event);
    hover = point;
    if (drag?.mode === 'pan') {
        camera.x = drag.x - (point.screen[0] - drag.start[0]) / camera.scale;
        camera.y = drag.y + (point.screen[1] - drag.start[1]) / camera.scale;
    } else if (drag?.mode === 'stroke' && within(...point.cell)) {
        drawStroke(drag.cell, point.cell);
        drag.cell = point.cell;
    }
    const [x, y] = point.cell;
    el('coordinate').textContent = `格子 (${x}, ${y}) · Unity (${x + view().origin[0]}, ${y + view().origin[1]})`;
    queueRender();
});

function endDrag() {
    if (drag?.mode === 'stroke') changed(drag.before);
    drag = null;
    map.style.cursor = '';
}
map.addEventListener('pointerup', endDrag);
map.addEventListener('pointercancel', endDrag);
map.addEventListener('lostpointercapture', endDrag);
map.addEventListener('pointerleave', () => { hover = null; queueRender(); });
map.addEventListener('contextmenu', event => event.preventDefault());
map.addEventListener('wheel', event => {
    event.preventDefault();
    zoomAt(...pointer(event).screen, Math.exp(-Math.max(-175, Math.min(175, event.deltaY)) * .003));
}, { passive: false });
mini.addEventListener('pointerdown', event => {
    const rect = mini.getBoundingClientRect();
    const g = overviewGeometry();
    camera.x = (event.clientX - rect.left - g.x) / g.scale;
    camera.y = (g.y - event.clientY + rect.top) / g.scale;
    queueRender();
});

function cancelPlacement() {
    routeStart = routeEnd = placement = null;
    refreshTip();
    renderInspector();
    queueRender();
}

window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (key === 'escape') { cancelPlacement(); return; }
    if (event.target instanceof HTMLElement && (event.target.closest('input, select, textarea, dialog') || event.target.isContentEditable)) return;
    if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
        event.preventDefault(); history(key === 'z' && !event.shiftKey); return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === ' ' && event.target === map) { event.preventDefault(); spaceHeld = true; }
    if (key === 'delete') removeSelected();
    const match = tools.find(item => item[3].toLowerCase() === key);
    if (match) setTool(match[0]);
});
window.addEventListener('keyup', event => { if (event.code === 'Space') spaceHeld = false; });
window.addEventListener('blur', () => { spaceHeld = false; });
new ResizeObserver(queueRender).observe(map);

function exportFile() {
    const cellChanges = Object.values(edits.cells);
    const assetGuids = new Set([...cellChanges.flatMap(edit => [edit.before, edit.after]),
        ...Object.values(edits.objects).map(edit => edit.after?.tileGuid)].filter(Boolean));
    const content = { schema: contract, version: 1, source: base.source, coordinates: 'section-local, Unity Y-up; world coordinates are included per edit',
        savedAt: new Date().toISOString(), notes: edits.notes, cellChanges, objectChanges: Object.values(edits.objects),
        tileAssets: Object.fromEntries([...assetGuids].map(guid => [guid, base.materials[guid].path])) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `SHORELESS-map-edits-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice('已导出 JSON，可以发回给我应用到 Unity');
}

function readEdits(content) {
    const legacy = base.compatibleDrafts.includes(content?.source?.sha256);
    if (content?.schema !== contract || content.version !== 1 || content.source?.scene !== base.source.scene ||
        (!legacy && content.source?.sha256 !== base.source.sha256))
        throw Error('改动文件与这份地图的基准版本不一致。');
    if (!Array.isArray(content.cellChanges) || !Array.isArray(content.objectChanges) || typeof content.notes !== 'string' || content.notes.length > 3000)
        throw Error('改动文件结构有误。');
    const result = initial();
    result.notes = content.notes;
    for (const edit of content.cellChanges) {
        const { section: id, realm: scope, layer, cell, before, after } = edit;
        const data = base.sections[id]?.views[scope]?.layers[layer];
        if (!data || !Array.isArray(cell) || cell.length !== 3 || !cell.every(Number.isInteger) || cell[2] !== 0 ||
            !within(cell[0], cell[1], base.sections[id].bounds) || (after !== null && !Object.hasOwn(base.materials, after))) throw Error('发现无效格子或材质。');
        const desired = legacy ? realmTile(after, scope, layer) : after;
        const normalized = sourceEntry(id, scope, layer, cell[0], cell[1], desired);
        if (normalized.tilemapId !== edit.tilemapId || (normalized.before !== before &&
            !(legacy && (normalized.before === desired || normalized.before === realmTile(before, scope, layer)))))
            throw Error(`格子 ${id} ${realmNames[scope]} (${cell[0]}, ${cell[1]}) 已变化，无法安全合并。`);
        if (normalized.before !== desired) result.cells[sourceKey(id, scope, layer, cell[0], cell[1])] = normalized;
    }
    for (const edit of Object.values(result.cells)) {
        if (edit.layer !== 'terrain' || edit.realm === 'coast' || !edit.before || edit.after) continue;
        const opposite = edit.realm === 'reality' ? 'illusion' : 'reality';
        const [x, y] = edit.cell;
        const key = sourceKey(edit.section, opposite, 'terrain', x, y);
        if (!result.cells[key] && sourceTiles.has(key))
            result.cells[key] = sourceEntry(edit.section, opposite, 'terrain', x, y, null);
    }
    for (const edit of content.objectChanges) {
        const { section: id, realm: scope, after } = edit;
        const dest = base.sections[id]?.views[scope];
        if (!dest || !/^([0-9]+|new-[a-z0-9-]+)$/.test(edit.id)) throw Error('物件不属于该区域。');
        const key = objectKey(id, scope, edit.id);
        const original = sourceObjects.get(key) || null;
        if (legacy && original && (!edit.before || JSON.stringify(original.at) !== JSON.stringify(edit.before.at) ||
            JSON.stringify(original.to) !== JSON.stringify(edit.before.to) || original.speed !== edit.before.speed))
            throw Error(`物件 ${original.name} 已变化，无法安全合并。`);
        if (legacy && !original && dest.objects.some(object => object.name.endsWith(` ${edit.id}`)))
            throw Error(`物件 ${edit.id} 已经写入 Unity，请保留旧 JSON 供核对。`);
        if (original && !original.editable) throw Error('改动包含受保护的机关。');
        if (!original && !after) throw Error('删除目标不存在。');
        const loc = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && within(...p, base.sections[id].bounds);
        if (after && (after.id !== edit.id || !['platform', 'checkpoint', 'coin'].includes(after.kind) ||
            (original && original.kind !== after.kind) || !loc(after.at))) throw Error('物件类型或坐标无效。');
        if (after?.kind === 'platform' && (!loc(after.to) || nearEqual(after.at, after.to) || !(after.speed >= .25 && after.speed <= 20) ||
            (!original && (!Number.isInteger(after.width) || after.width < 1 || after.width > 12 || !Number.isInteger(after.height) || after.height < 1 || after.height > 5))))
            throw Error('移动平台的尺寸、速度或路线无效。');
        const style = after?.material || 'grey';
        if (after?.kind === 'platform' && !original && (!Object.hasOwn(platformStyles, style) ||
            (platformStyles[style][1] !== 'both' && platformStyles[style][1] !== scope))) throw Error('移动平台颜色与形态不匹配。');
        const target = after && (original ? { ...original, at: after.at, ...(original.kind === 'platform' && { to: after.to, speed: after.speed }) } :
            { id: edit.id, name: objectNames[after.kind], kind: after.kind, at: after.at, editable: true,
                ...(after.kind === 'platform' ? { to: after.to, width: after.width, height: after.height,
                    speed: after.speed, material: style, tileGuid: realmTile(base.palette[style], scope, ['blue', 'red'].includes(style) ? style : 'terrain') } :
                    after.kind === 'coin' ? { value: 1, sprite: base.coin } :
                    { action: scope === 'coast' ? 6 : 4, stage: scope === 'coast' ? 0 : Number(id) - 2 }) });
        const world = (p) => p.map((n, i) => unit(n + dest.origin[i]));
        result.objects[key] = { op: original ? (target ? 'update' : 'remove') : 'add', section: id, realm: scope,
            root: dest.root, id: edit.id, before: original, after: target,
            ...(target && { worldAt: world(target.at), ...(target.to && { worldDestination: world(target.to) }) }) };
    }
    return result;
}

function review() {
    const lines = [];
    for (const [id, data] of Object.entries(base.sections)) {
        for (const scope of Object.keys(data.views)) {
            const cells = Object.values(edits.cells).filter(edit => edit.section === id && edit.realm === scope);
            const items = Object.values(edits.objects).filter(edit => edit.section === id && edit.realm === scope);
            if (!cells.length && !items.length) continue;
            lines.push(`${id} ${sectionNames[id]}  /  ${realmNames[scope]}`);
            for (const edit of cells) {
                const change = edit.after ? `${edit.before ? '替换' : '添加'} ${base.materials[edit.after].name}` : '删除方块';
                lines.push(`  (${edit.cell[0]}, ${edit.cell[1]})  ${change} · ${edit.layer}`);
            }
            for (const edit of items) {
                const object = edit.after || edit.before;
                lines.push(`  ${ { add: '添加', update: '修改', remove: '删除' }[edit.op] } ${object.name} (${object.at.join(', ')})${object.to ? ` → (${object.to.join(', ')})` : ''}`);
            }
        }
    }
    if (edits.notes) lines.push('', `备注：${edits.notes}`);
    el('summaryContent').textContent = lines.join('\n') || '目前没有改动。';
    el('summary').showModal();
}

el('undo').addEventListener('click', () => history(true));
el('redo').addEventListener('click', () => history(false));
el('fit').addEventListener('click', () => fit());
el('zoomIn').addEventListener('click', () => zoomAt(map.clientWidth / 2, map.clientHeight / 2, 1.25));
el('zoomOut').addEventListener('click', () => zoomAt(map.clientWidth / 2, map.clientHeight / 2, .8));
el('cancelRoute').addEventListener('click', cancelPlacement);
el('review').addEventListener('click', review);
el('export').addEventListener('click', exportFile);
el('import').addEventListener('click', () => el('file').click());
el('file').addEventListener('change', async () => {
    const file = el('file').files[0];
    el('file').value = '';
    if (!file) return;
    try {
        if (file.size > 10 * 1024 * 1024) throw Error('这个文件太大。');
        const imported = readEdits(JSON.parse(await file.text()));
        const before = clone(edits);
        edits = imported;
        selected = null;
        cancelPlacement();
        el('notes').value = edits.notes;
        changed(before, true);
        notice('已导入改动并核对共享地块的删除 · 可撤销恢复之前的草稿');
    } catch (error) { notice(error.message, true); }
});
for (const id of ['grid', 'routes', 'context', 'ghost']) el(id).addEventListener('change', queueRender);
let noteBefore = null;
el('notes').addEventListener('focus', () => noteBefore = clone(edits));
el('notes').addEventListener('input', event => { edits.notes = event.target.value; save(); });
el('notes').addEventListener('blur', () => { if (noteBefore) changed(noteBefore); noteBefore = null; });

try {
    const digest = [base.source.sha256, ...base.compatibleDrafts].find(hash => localStorage.getItem(`shoreless-map-edits-${hash}`));
    const cached = digest && JSON.parse(localStorage.getItem(`shoreless-map-edits-${digest}`));
    if (cached) {
        edits = readEdits({ schema: contract, version: 1, source: { ...base.source, sha256: digest }, notes: cached.notes,
            cellChanges: Object.values(cached.cells), objectChanges: Object.values(cached.objects) });
        save();
        el('draftStatus').textContent = '已恢复浏览器草稿';
    } else el('draftStatus').textContent = '地图已载入';
} catch { el('draftStatus').textContent = '通过导出保存草稿'; }
el('notes').value = edits.notes;
refresh();
el('workbenchHeader').hidden = false;
el('workbenchLayout').hidden = false;
fit(false);
el('launchHelp').hidden = true;
