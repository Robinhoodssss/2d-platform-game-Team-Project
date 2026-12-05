using UnityEngine;
using UnityEngine.Tilemaps;

[DefaultExecutionOrder(-50)]
[RequireComponent(typeof(Rigidbody2D))]
public sealed class ShorelessPlatform : MonoBehaviour
{
    public ShorelessWater water;
    public Transform destination;
    public int waterSurface;
    public bool followWaterToLowTide;
    [SerializeField] bool followWaterWithoutLimits;
    public float speed = 3.5f;

    Rigidbody2D body;
    Vector2 origin;
    bool returning;
    float bottomOffset;

    public Vector2 Velocity { get; private set; }

    void Awake()
    {
        body = GetComponent<Rigidbody2D>();
        origin = body.position;
        if (water)
        {
            // The water renderer and the floating collider update in the same physics step.
            body.interpolation = RigidbodyInterpolation2D.None;
            var tiles = GetComponentInChildren<Tilemap>();
            bottomOffset = float.PositiveInfinity;
            foreach (var cell in tiles.cellBounds.allPositionsWithin)
            {
                if (tiles.HasTile(cell))
                    bottomOffset = Mathf.Min(bottomOffset, tiles.CellToWorld(cell).y - origin.y);
            }
        }
    }

    public void ResetToStart()
    {
        returning = false;
        if (water)
        {
            body.position = new Vector2(origin.x, FloatHeight());
        }
        else
        {
            body.position = origin;
        }
        Velocity = Vector2.zero;
    }

    float FloatHeight()
    {
        float waterY = water.SurfaceY(waterSurface);
        float target = waterY - bottomOffset - .12f;
        // The upper tower raft stays on its support until the flood reaches its base.
        if (followWaterWithoutLimits)
            return water.Flooding ? Mathf.Max(origin.y, target) : origin.y;
        float upper = destination ? destination.position.y : origin.y + water.amplitude;
        float lower = followWaterToLowTide ? float.NegativeInfinity : origin.y;
        return Mathf.Clamp(target, lower, upper);
    }

    void FixedUpdate()
    {
        Vector2 next = body.position;
        if (water)
        {
            next.y = FloatHeight();
        }
        else if (destination)
        {
            Vector2 target = returning ? origin : (Vector2)destination.position;
            next = Vector2.MoveTowards(body.position, target, speed * Time.fixedDeltaTime);
            if (next == target)
                returning = !returning;
        }

        Velocity = (next - body.position) / Time.fixedDeltaTime;
        body.MovePosition(next);
    }
}
