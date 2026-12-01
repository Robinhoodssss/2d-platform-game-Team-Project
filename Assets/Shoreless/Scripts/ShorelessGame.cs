using UnityEngine;

public sealed class ShorelessGame : MonoBehaviour
{
    public ShorelessPlayer player;
    public Camera view;
    public Transform shoreStart;
    public Transform towerStart;
    public Transform reality;
    public Transform illusion;
    public Transform[] cameraMarks;
    public float[] stageEntries;
    public float[] fallLimits;
    public float[] stageSizes;
    public ShorelessWater towerWater;

    public bool InTower { get; private set; }
    public bool InIllusion { get; private set; }
    public bool Finished { get; private set; }
    public int Stage { get; private set; }

    Vector2 checkpoint;
    int checkpointStage;
    bool checkpointFlood;
    bool checkpointFast;
    float checkpointWater;
    float nextAltarTime;
    public float RealmHeight => InIllusion ? illusion.position.y - reality.position.y : 0f;

    void Start()
    {
        checkpoint = shoreStart.position;
        player.Teleport(checkpoint);
    }

    void LateUpdate()
    {
        if (!InTower)
        {
            if (player.FeetY < -9f) Respawn();
            view.orthographicSize = 8.5f;
            float halfWidth = view.orthographicSize * view.aspect;
            float right = 116f - halfWidth;
            float x = Mathf.Clamp(player.transform.position.x, halfWidth, Mathf.Max(halfWidth, right));
            view.transform.position = new Vector3(x, 6f, -10f);
            return;
        }

        float feet = player.FeetY - RealmHeight;
        if (!Finished && (feet < fallLimits[Stage] || (towerWater.Flooding && feet + .18f < towerWater.Height)))
        {
            Respawn();
            feet = player.FeetY - RealmHeight;
        }

        if (player.Grounded && Stage + 1 < stageEntries.Length && feet >= stageEntries[Stage + 1])
            Stage++;

        view.orthographicSize = stageSizes[Stage];
        view.transform.position = cameraMarks[Stage].position + Vector3.up * RealmHeight;
    }

    public void Touch(ShorelessTrigger.Action action, Vector2 point, int section)
    {
        if (action != ShorelessTrigger.Action.Gate && (!InTower || Finished || section < Stage)) return;
        switch (action)
        {
            case ShorelessTrigger.Action.Gate:
                if (InTower) return;
                InTower = true;
                Stage = 0;
                checkpoint = towerStart.position;
                checkpointWater = towerWater.low;
                towerWater.ResetTo(checkpointWater, false, false);
                player.Teleport(checkpoint);
                break;

            case ShorelessTrigger.Action.Altar:
                if (Time.time < nextAltarTime) return;
                // The new altar overlaps the player on arrival. Ignore that one enter event.
                nextAltarTime = Time.time + .35f;
                float previous = RealmHeight;
                InIllusion = !InIllusion;
                player.Teleport((Vector2)player.transform.position + Vector2.up * (RealmHeight - previous));
                SetAltarLifts(section);
                break;

            case ShorelessTrigger.Action.Flood:
                Stage = Mathf.Max(Stage, 1);
                towerWater.BeginRise(point.y - RealmHeight - 3f);
                SaveCheckpoint(point, true, false);
                break;

            case ShorelessTrigger.Action.FasterFlood:
                Stage = Mathf.Max(Stage, 2);
                towerWater.SpeedUp(point.y - RealmHeight - 3f);
                SaveCheckpoint(point, true, true);
                break;

            case ShorelessTrigger.Action.Checkpoint:
                SaveCheckpoint(point, towerWater.Flooding, Stage >= 2 && towerWater.Flooding);
                break;

            case ShorelessTrigger.Action.Finish:
                Finished = true;
                Debug.Log("SHORELESS tower completed");
                break;
        }
    }

    System.Collections.Generic.IEnumerable<ShorelessPlatform> GetComponentsInTower()
    {
        foreach (var tower in new[] { reality, illusion })
            foreach (var lift in tower.GetComponentsInChildren<ShorelessPlatform>())
                yield return lift;
    }

    void SetAltarLifts(int section)
    {
        Transform active = InIllusion ? illusion : reality;
        // The four section roots occupy indices 0 to 3 in each tower.
        Transform room = active.GetChild(section);
        foreach (var lift in GetComponentsInTower())
            lift.SetMoving(lift.transform.IsChildOf(room));
    }

    void SaveCheckpoint(Vector2 point, bool flood, bool fast)
    {
        // Store the same checkpoint height in either version of the map.
        checkpoint = point + Vector2.up * (.61f - RealmHeight);
        checkpointStage = Stage;
        checkpointFlood = flood;
        checkpointFast = fast;
        checkpointWater = flood ? Mathf.Min(towerWater.Height, checkpoint.y - 2.5f) : towerWater.low;
    }

    public void Respawn()
    {
        if (Finished) return;
        player.Teleport(checkpoint + Vector2.up * RealmHeight);
        if (!InTower) return;

        Stage = checkpointStage;
        towerWater.ResetTo(checkpointWater, checkpointFlood, checkpointFast);
        foreach (var lift in GetComponentsInTower())
            lift.ResetToStart();
    }
}
