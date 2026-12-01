using UnityEngine;

public sealed class ShorelessTrigger : MonoBehaviour
{
    public enum Action { Gate, Flood = 2, FasterFlood, Checkpoint, Finish }

    public ShorelessGame game;
    public Action action;
    public int section;
    public Animator saveEffect;

    void OnTriggerEnter2D(Collider2D other)
    {
        if (other.GetComponent<ShorelessPlayer>())
            game.Touch(action, transform.position, section, saveEffect);
    }
}
