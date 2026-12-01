GHOST CITY VFX - 80 SPOOKY PIXEL EFFECTS  v2.0
by GhostWorks Media

FILES
  vfx-sheet.png     every effect in one sheet: 80 rows x 8 frames, 32x32 each (atlas)
  vfx-sheet.json    name, group, row, frames, fps and loop for every effect (frame data)
  effects/          each effect as its own 256x32 strip (8 frames left to right), plain
  outlined/         the same strips with a 1px dark outline (reads on light backgrounds)
  gifs/             one animated GIF per effect (6x, dark background) for quick previews
  2x/               the plain strips and the sheet at 2x (64x64 frames; scaled, not redrawn)
  player/index.html open it in a browser to preview every effect (works offline)
  palette.hex / .gpl / .png   the Ghost City palette (matches Ghost Alley and Top-Down Town)

EFFECTS (80)   (* = loops; the others play once and end empty)
  hits: hit-spark, slash-arc, ghost-hit, punch-ring, shield-block
  lantern fire: lantern-burst, flame-puff, fireball*, ember-trail*, lantern-glow*, fire-ring, fire-wall*
  spirit magic: soul-orb*, wisp-trail*, spirit-portal*, teleport-out, teleport-in, ecto-splash, haunt-swirl*, curse-ring*
  weather: rain-splash, lightning, snow-puff, bubble-pop
  pickups: coin-sparkle*, heart-pop, star-collect, level-up, buff-up*, heal-plus*, glint, heal-ring
  smoke and dust: dust-puff, smoke-poof, jump-dust, dark-poof, confetti
  melee slashes: slash-down, slash-up, slash-horizontal, slash-vertical, crescent-slash, x-slash, triple-claw, double-slash, stab-thrust, whirlwind-slash, sword-smear
  impacts: heavy-smash, ground-slam, uppercut-burst, crit-burst, impact-ring, bonk-stars*, bite, arrow-pierce, whip-crack, shockwave, parry-spark, explosion
  dark magic: ice-shard-burst, poison-cloud*, curse-mark, dark-orb*, holy-pillar, ghost-dash, summon-circle*, shield-bubble, bat-swarm*, web-burst, meteor, magic-missile*, bone-shatter, poison-splash, tornado*, frost-nova, electric-arc*
  environment: candle-flame*, cauldron-bubbles*, crow-flock*

TIPS
  Draw each frame centred on the spot where the effect happens. Every frame has a 1px empty margin.
  Scale by whole numbers (2x, 3x, 4x) with nearest-neighbour filtering so pixels stay sharp.
  fps in the JSON is a suggestion; hits feel best fast (14-16), magic slower (8-10).
  Slashes are drawn for one direction; flip or rotate them in your engine for the others.

NOT INCLUDED
  Aseprite source files, a drawn 64x64 version (2x is a scaled copy), engine-specific import files.

HOW IT WAS MADE
  The pixels are drawn by a Python program written with an AI assistant (Claude),
  then checked by a person. No AI image generator was used.

LICENSE: see LICENSE.txt (commercial use OK; don't resell or re-share the raw files).
CONTACT: ghostworksmedia05@gmail.com
