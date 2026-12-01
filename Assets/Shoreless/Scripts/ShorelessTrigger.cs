using UnityEngine;

public sealed class ShorelessTrigger : MonoBehaviour
{
    public enum Action { Gate, Altar, Flood, FasterFlood, Checkpoint, Finish }

    public ShorelessGame game;
    public Action action;
    public int section;

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.GetComponent<ShorelessPlayer>())
            game.Touch(action, transform.position, section);
    }
}
