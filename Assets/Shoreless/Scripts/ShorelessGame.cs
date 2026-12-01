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
    public ShorelessWater shoreWater;
    public ShorelessWater towerWater;
    public TextMesh leverPrompt;

    public bool InTower { get; private set; }
    public bool InIllusion { get; private set; }
    public bool Finished { get; private set; }
    public int Stage { get; private set; }

    Vector2 checkpoint;
    int checkpointStage;
    bool checkpointFlood;
    bool checkpointFast;
    float checkpointWater;
    ShorelessWaterLever[] levers;
    public float RealmHeight => InIllusion ? illusion.position.y - reality.position.y : 0f;

    void Start()
    {
        levers = FindObjectsOfType<ShorelessWaterLever>();
        checkpoint = shoreStart.position;
        player.Teleport(checkpoint);
    }

    void Update()
    {
        if (Input.GetKeyDown(KeyCode.F)) TrySwitchRealm();

        ShorelessWaterLever closest = null;
        float bestDistance = float.PositiveInfinity;
        foreach (var lever in levers)
        {
            if (lever.water != (InTower ? towerWater : shoreWater) || !lever.CanPull) continue;
            float distance = (lever.transform.position - player.transform.position).sqrMagnitude;
            if (distance >= bestDistance) continue;
            closest = lever;
            bestDistance = distance;
        }

        if (closest && Input.GetKeyDown(KeyCode.E) && closest.TryPull())
            closest = null;
        leverPrompt.gameObject.SetActive(closest != null);
    }

    public bool TrySwitchRealm()
    {
        if (!InTower || Finished) return false;
        float offset = illusion.position.y - reality.position.y;
        if (InIllusion) offset = -offset;
        Vector2 target = (Vector2)player.transform.position + Vector2.up * offset;
        if (!player.CanArriveAt(target)) return false;

        InIllusion = !InIllusion;
        player.Teleport(target, preserveMotion: true);
        SetSectionLifts(Stage);
        return true;
    }

    void LateUpdate()
    {
        if (!InTower)
        {
            if (player.FeetY <= shoreWater.SurfaceY(0)) Respawn();
            view.orthographicSize = 8.5f;
            float halfWidth = view.orthographicSize * view.aspect;
            float right = 116f - halfWidth;
            float x = Mathf.Clamp(player.transform.position.x, halfWidth, Mathf.Max(halfWidth, right));
            view.transform.position = new Vector3(x, 6f, -10f);
            return;
        }

        float feet = player.FeetY - RealmHeight;
        int waterSurface = InIllusion ? 1 : 0;
        if (!Finished && (feet < fallLimits[Stage] || player.FeetY <= towerWater.SurfaceY(waterSurface)))
        {
            Respawn();
            feet = player.FeetY - RealmHeight;
        }

        if (player.Grounded && Stage + 1 < stageEntries.Length && feet >= stageEntries[Stage + 1])
            Stage++;

        view.orthographicSize = stageSizes[Stage];
        view.transform.position = cameraMarks[Stage].position + Vector3.up * RealmHeight;
    }

    public void Touch(ShorelessTrigger.Action action, Vector2 point, int section, Animator saveEffect = null)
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

            case ShorelessTrigger.Action.Flood:
                Stage = Mathf.Max(Stage, 1);
                towerWater.BeginRise(point.y - RealmHeight - 3f);
                SaveCheckpoint(point, true, false, saveEffect);
                break;

            case ShorelessTrigger.Action.FasterFlood:
                Stage = Mathf.Max(Stage, 2);
                towerWater.SpeedUp(point.y - RealmHeight - 3f);
                SaveCheckpoint(point, true, true, saveEffect);
                break;

            case ShorelessTrigger.Action.Checkpoint:
                SaveCheckpoint(point, towerWater.Flooding, Stage >= 2 && towerWater.Flooding, saveEffect);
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

    void SetSectionLifts(int section)
    {
        Transform active = InIllusion ? illusion : reality;
        // The four section roots occupy indices 0 to 3 in each tower.
        Transform room = active.GetChild(section);
        foreach (var lift in GetComponentsInTower())
            lift.SetMoving(lift.transform.IsChildOf(room));
    }

    void SaveCheckpoint(Vector2 point, bool flood, bool fast, Animator saveEffect)
    {
        // Store the same checkpoint height in either version of the map.
        checkpoint = point + Vector2.up * (.61f - RealmHeight);
        checkpointStage = Stage;
        checkpointFlood = flood;
        checkpointFast = fast;
        checkpointWater = flood ? Mathf.Min(towerWater.Height, checkpoint.y - 2.5f) : towerWater.low;
        if (saveEffect) saveEffect.Play("Save", 0, 0f);
    }

    public void Respawn()
    {
        if (Finished) return;
        player.Teleport(checkpoint + Vector2.up * RealmHeight);
        if (!InTower)
        {
            if (shoreWater.Frozen) shoreWater.ResetTo(shoreWater.low, false, false);
            return;
        }

        Stage = checkpointStage;
        towerWater.ResetTo(checkpointWater, checkpointFlood, checkpointFast);
        foreach (var lift in GetComponentsInTower())
            lift.ResetToStart();
    }
}
