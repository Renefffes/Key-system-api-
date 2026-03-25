const express = require("express");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(express.json());

// { [key]: { key, hwid, enabled, duration_seconds, expires_at, remaining_ms, created_at } }
const keys = {};

// Tick every second — only counts down enabled keys, deletes expired ones
setInterval(() => {
  const now = Date.now();
  for (const k in keys) {
    const entry = keys[k];
    if (!entry.enabled) continue; // paused, skip countdown
    if (now >= entry.expires_at) {
      delete keys[k]; // time's up, auto-delete
    }
  }
}, 1000);

// POST /key
// Create:  { action: "create", duration_seconds: number, hwid?: string }
// Update:  { action: "update", key: string, hwid?: string, enabled?: boolean }
app.post("/key", (req, res) => {
  const { action } = req.body;

  // --- CREATE ---
  if (action === "create") {
    const { duration_seconds, hwid } = req.body;
    if (!duration_seconds || typeof duration_seconds !== "number") {
      return res.status(400).json({ error: "duration_seconds (number) is required" });
    }

    const key = uuidv4();
    const now = Date.now();

    keys[key] = {
      key,
      hwid: hwid || null,
      enabled: true,
      duration_seconds,
      expires_at: now + duration_seconds * 1000,
      created_at: new Date(now).toISOString(),
    };

    return res.status(201).json(keys[key]);
  }

  // --- UPDATE ---
  if (action === "update") {
    const { key, hwid, enabled } = req.body;
    if (!key) return res.status(400).json({ error: "key is required" });

    const entry = keys[key];
    if (!entry) return res.status(404).json({ error: "Key not found" });

    // Handle enable/disable — freeze or restore remaining time
    if (typeof enabled === "boolean" && enabled !== entry.enabled) {
      const now = Date.now();
      if (!enabled) {
        // Disabling: save how much time is left
        entry.remaining_ms = Math.max(0, entry.expires_at - now);
      } else {
        // Re-enabling: resume countdown from where it paused
        entry.expires_at = now + (entry.remaining_ms ?? 0);
        delete entry.remaining_ms;
      }
      entry.enabled = enabled;
    }

    // Update HWID if provided (pass null to clear it)
    if (hwid !== undefined) entry.hwid = hwid;

    return res.json(entry);
  }

  return res.status(400).json({ error: "action must be 'create' or 'update'" });
});

// GET /get — list all keys with live time remaining
app.get("/get", (req, res) => {
  const now = Date.now();

  const result = Object.values(keys).map((entry) => ({
    key: entry.key,
    hwid: entry.hwid,
    enabled: entry.enabled,
    duration_seconds: entry.duration_seconds,
    time_remaining_seconds: entry.enabled
      ? Math.max(0, Math.floor((entry.expires_at - now) / 1000))
      : Math.floor((entry.remaining_ms ?? 0) / 1000), // frozen when disabled
    created_at: entry.created_at,
  }));

  return res.json(result);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Key API running on port ${PORT}`));