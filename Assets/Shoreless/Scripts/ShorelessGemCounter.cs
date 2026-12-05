using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Tilemaps;
using UnityEngine.UI;

public sealed class ShorelessGemCounter : MonoBehaviour
{
    [SerializeField] ShorelessGame game;
    [SerializeField] Text count;

    readonly Dictionary<Vector2Int, List<ShorelessGem>> gems = new();
    int collected;

    void Start()
    {
        AddGems(game.shoreStart.parent, Vector3.zero);
        AddGems(game.reality, Vector3.zero);
        AddGems(game.illusion, game.illusion.position - game.reality.position);
        count.text = ": 0";
    }

    void AddGems(Transform room, Vector3 realmOffset)
    {
        foreach (var map in room.GetComponentsInChildren<Tilemap>())
        {
            foreach (var cell in map.cellBounds.allPositionsWithin)
            {
                var sprite = map.GetSprite(cell);
                if (!sprite || sprite.name != "gem_blue") continue;

                Vector3 center = map.GetCellCenterWorld(cell);
                // Both versions of the same tower cell represent one collectible.
                Vector2Int key = Vector2Int.FloorToInt(center - realmOffset);
                if (!gems.TryGetValue(key, out var copies))
                {
                    copies = new List<ShorelessGem>();
                    gems.Add(key, copies);
                }

                var pickup = new GameObject("Blue gem pickup");
                pickup.layer = LayerMask.NameToLayer("Ignore Raycast");
                pickup.transform.SetParent(map.transform);
                pickup.transform.position = center;
                var trigger = pickup.AddComponent<CircleCollider2D>();
                trigger.radius = .42f;
                trigger.isTrigger = true;
                var gem = pickup.AddComponent<ShorelessGem>();
                gem.Initialize(this, key, map, cell);
                copies.Add(gem);
            }
        }
    }

    internal void Collect(Vector2Int key)
    {
        if (!gems.TryGetValue(key, out var copies)) return;

        gems.Remove(key);
        foreach (var copy in copies) copy.Remove();
        count.text = $": {++collected}";
    }
}

