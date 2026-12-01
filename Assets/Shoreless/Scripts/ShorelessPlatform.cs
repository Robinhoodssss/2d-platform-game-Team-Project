using UnityEngine;
using UnityEngine.Tilemaps;

[DefaultExecutionOrder(-50)]
[RequireComponent(typeof(Rigidbody2D))]
public sealed class ShorelessPlatform : MonoBehaviour
{
    public ShorelessWater water;
    public Transform destination;
    public float waterOrigin;
    public float speed = 3.5f;

    Rigidbody2D body;
    Vector2 origin;
    bool moving;
    float bottomOffset;
    float floatVelocity;

    public Vector2 Velocity { get; private set; }

    void Awake()
    {
        body = GetComponent<Rigidbody2D>();
        origin = body.position;
        if (water)
        {
            var tiles = GetComponentInChildren<Tilemap>();
            bottomOffset = float.PositiveInfinity;
            foreach (var cell in tiles.cellBounds.allPositionsWithin)
            {
                if (tiles.HasTile(cell))
                    bottomOffset = Mathf.Min(bottomOffset, tiles.CellToWorld(cell).y - origin.y);
            }
        }
    }

    public void SetMoving(bool enabled)
    {
        moving = enabled;
    }

    public void ResetToStart()
    {
        moving = false;
        if (water)
        {
            body.position = new Vector2(origin.x, FloatHeight());
            floatVelocity = 0f;
        }
        else
        {
            body.position = origin;
        }
        Velocity = Vector2.zero;
    }

    float FloatHeight()
    {
        float waterY = waterOrigin + water.Height;
        float target = waterY - bottomOffset - .12f;
        float upper = destination ? destination.position.y : origin.y + water.amplitude;
        return Mathf.Clamp(target, origin.y, upper);
    }

    void FixedUpdate()
    {
        Vector2 next = body.position;
        if (water)
        {
            float target = FloatHeight();
            next.y = Mathf.SmoothDamp(next.y, target, ref floatVelocity, .14f, Mathf.Infinity, Time.fixedDeltaTime);
            if (target == origin.y && Mathf.Abs(next.y - origin.y) < .005f)
            {
                next.y = origin.y;
                floatVelocity = 0f;
            }
        }
        else if (moving && destination)
        {
            next = Vector2.MoveTowards(body.position, destination.position, speed * Time.fixedDeltaTime);
        }

        Velocity = (next - body.position) / Time.fixedDeltaTime;
        body.MovePosition(next);
    }
}
