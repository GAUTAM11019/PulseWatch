const User = require("../models/user");
const Monitor = require("../models/Monitor");
const Incident = require("../models/incident");
const IncidentUpdate = require("../models/incidentUpdate");
const Check = require("../models/check");

// Per-process cache for a single server instance. The revision fences in-flight reads on writes.
const cache = new Map();
let revision = 0;
function invalidate(owner, ...slugs) {
  revision++;
  for (const [slug, entry] of cache) {
    if (entry.owner === String(owner) || slugs.includes(slug)) cache.delete(slug);
  }
}
const dayMs = 86400000;
function overall(monitors) {
  const down = monitors.filter(m => m.currentStatus === "down").length;
  if (down) return down === monitors.length ? "major_outage" : "partial_outage";
  return monitors.some(m => m.currentStatus === "up") ? "operational" : "no_data";
}
function uptime(success, total) {
  return total ? Math.round(success * 10000 / total) / 100 : null;
}
function incidentQuery(ids, resolvedSince) {
  const pipeline = [
    { $match: { monitor: { $in: ids }, resolvedAt: resolvedSince ? { $gte: resolvedSince } : null } },
    { $sort: resolvedSince ? { resolvedAt: -1, _id: -1 } : { startedAt: -1, _id: -1 } },
  ];
  if (resolvedSince) pipeline.push({ $limit: 20 });
  pipeline.push({ $lookup: {
    from: IncidentUpdate.collection.name, localField: "_id", foreignField: "incidentId",
    pipeline: [{ $sort: { createdAt: -1, _id: -1 } }, { $limit: 50 },
      { $project: { _id: 0, status: 1, message: 1, createdAt: 1 } }],
    as: "updates",
  } });
  return Incident.aggregate(pipeline);
}

async function publicStatus(slug) {
  const now = new Date();
  const cached = cache.get(slug);
  if (cached && cached.expiresAt > +now) return cached.payload;
  const version = revision;
  const user = await User.findOne({ "statusPage.slug": slug, "statusPage.isEnabled": true })
    .select("statusPage").lean();
  if (!user) return null;
  const monitors = await Monitor.find({ owner: user._id, showOnStatusPage: true })
    .select("name publicName currentStatus").sort({ createdAt: 1 }).lean();
  if (!monitors.length) return null;
  const names = new Map(monitors.map(m => [String(m._id), m.publicName || m.name]));
  const ids = monitors.map(m => m._id);
  const first = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 89);
  const dates = Array.from({ length: 90 }, (_, i) => new Date(first + i * dayMs).toISOString().slice(0, 10));
  const [rows, active, recent] = await Promise.all([
    Check.aggregate([
      { $match: { monitor: { $in: ids }, createdAt: { $gte: new Date(first), $lte: now } } },
      { $group: { _id: { monitor: "$monitor", date: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } } },
        total: { $sum: 1 }, success: { $sum: { $cond: [{ $eq: ["$status", "up"] }, 1, 0] } } } },
    ]),
    incidentQuery(ids, null), incidentQuery(ids, new Date(+now - 30 * dayMs)),
  ]);
  const counts = new Map(rows.map(r => [r._id.monitor + "/" + r._id.date, r]));
  const payload = {
    page: { title: user.statusPage.title || "Service status", description: user.statusPage.description || "" },
    overall: overall(monitors), generatedAt: now.toISOString(),
    monitors: monitors.map(m => {
      let total = 0, success = 0;
      const days = dates.map(date => {
        const row = counts.get(m._id + "/" + date);
        if (!row) return { date, uptime: null, checks: 0 };
        total += row.total;
        success += row.success;
        return { date, uptime: uptime(row.success, row.total), checks: row.total };
      });
      return { name: names.get(String(m._id)), status: m.currentStatus || "unknown", uptime90d: uptime(success, total), days };
    }),
    activeIncidents: active.map(i => ({ monitorName: names.get(String(i.monitor)), startedAt: i.startedAt,
      status: i.updates[0]?.status || "investigating", updates: i.updates.reverse() })),
    recentIncidents: recent.map(i => ({ monitorName: names.get(String(i.monitor)), startedAt: i.startedAt,
      resolvedAt: i.resolvedAt, durationSeconds: Math.max(0, Math.floor((i.resolvedAt - i.startedAt) / 1000)),
      postMortem: i.postMortem?.summary || null, updates: i.updates.reverse() })),
  };
  if (revision !== version) return publicStatus(slug);
  for (const [key, entry] of cache) if (entry.expiresAt <= +now) cache.delete(key);
  cache.set(slug, { owner: String(user._id), expiresAt: +now + 30000, payload });
  return payload;
}
module.exports = { publicStatus, invalidate, overall };
