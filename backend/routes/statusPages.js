const router = require("express").Router();
const mongoose = require("mongoose");
const { rateLimit } = require("express-rate-limit");
const auth = require("../middleware/auth");
const User = require("../models/user");
const Monitor = require("../models/Monitor");
const Incident = require("../models/incident");
const Update = require("../models/incidentUpdate");
const { validSlug } = require("../utils/statusPage");
const { publicStatus, invalidate } = require("../services/publicStatus");

const limiter = rateLimit({ windowMs: 60000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false,
  message: { message: "Too many status requests. Try again in a minute." } });
router.get("/public/status/:slug", limiter, async (req, res) => {
  const slug = req.params.slug.toLowerCase();
  const data = validSlug(slug) && await publicStatus(slug);
  if (!data) return res.status(404).json({ message: "Status page not found" });
  res.set("Cache-Control", "public, max-age=30").json(data);
});

function settings(page = {}) {
  return { slug: page.slug || "", title: page.title || "", description: page.description || "", isEnabled: Boolean(page.isEnabled) };
}
router.get("/status-page", auth, async (req, res) => {
  const user = await User.findById(req.userId).select("statusPage").lean();
  if (!user) return res.status(404).json({ message: "User not found" });
  res.json(settings(user.statusPage));
});
router.put("/status-page", auth, async (req, res) => {
  const body = req.body || {};
  const user = await User.findById(req.userId).select("statusPage").lean();
  if (!user) return res.status(404).json({ message: "User not found" });
  const previous = settings(user.statusPage);
  const page = { ...previous };
  for (const [key, max] of [["slug", 30], ["title", 80], ["description", 280]]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "string" || body[key].trim().length > max)
      return res.status(400).json({ message: "Invalid " + key + " (maximum " + max + " characters)" });
    page[key] = body[key].trim();
  }
  page.slug = page.slug.toLowerCase();
  if (page.slug && !validSlug(page.slug)) return res.status(400).json({ message: "Choose an available, non-reserved slug of 3–30 letters, digits or hyphens." });
  if (body.isEnabled !== undefined) page.isEnabled = body.isEnabled;
  if (typeof page.isEnabled !== "boolean" || (page.isEnabled && !page.slug))
    return res.status(400).json({ message: "Enabling a status page requires a slug and a boolean enable setting." });
  if (!page.slug) delete page.slug;
  try {
    await User.updateOne({ _id: req.userId }, { $set: { statusPage: page } }, { runValidators: true });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "That status page slug is already in use." });
    throw error;
  }
  invalidate(req.userId, previous.slug, page.slug);
  res.json(settings(page));
});

const incidentPath = "/monitors/:monitorId/incidents/:incidentId";
async function ownedIncident(req, res, next) {
  const { monitorId, incidentId } = req.params;
  if (![monitorId, incidentId].every(id => mongoose.isObjectIdOrHexString(id)))
    return res.status(400).json({ message: "Invalid monitor or incident ID" });
  const monitor = await Monitor.exists({ _id: monitorId, owner: req.userId });
  const incident = monitor && await Incident.findOne({ _id: incidentId, monitor: monitorId });
  if (!incident) return res.status(404).json({ message: "Incident not found" });
  req.incident = incident;
  next();
}
router.get(incidentPath + "/updates", auth, ownedIncident, async (req, res) => {
  res.json(await Update.find({ incidentId: req.params.incidentId }).select("status message createdAt").sort({ createdAt: 1, _id: 1 }));
});
router.post(incidentPath + "/updates", auth, ownedIncident, async (req, res) => {
  const { status, message } = req.body || {};
  const allowed = req.incident.resolvedAt ? ["resolved"] : ["investigating", "identified", "monitoring"];
  if (!allowed.includes(status)) return res.status(400).json({ message: "Update status must be " + allowed.join(" or ") });
  if (typeof message !== "string" || !message.trim() || message.trim().length > 1000)
    return res.status(400).json({ message: "Enter a message of 1–1000 characters." });
  const update = await Update.create({ ...req.params, userId: req.userId, status, message: message.trim() });
  invalidate(req.userId);
  res.status(201).json({ status, message: update.message, createdAt: update.createdAt });
});
router.patch(incidentPath + "/postmortem", auth, ownedIncident, async (req, res) => {
  if (!req.incident.resolvedAt) return res.status(400).json({ message: "Post-mortem is available once the incident resolves." });
  const summary = req.body?.summary;
  if (typeof summary !== "string" || summary.trim().length > 2000)
    return res.status(400).json({ message: "Enter a summary of up to 2000 characters." });
  const postMortem = { summary: summary.trim(), updatedAt: new Date() };
  await Incident.updateOne({ _id: req.incident._id, monitor: req.params.monitorId }, { $set: { postMortem } });
  invalidate(req.userId);
  res.json(postMortem);
});
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  res.status(500).json({ message: "Unable to load or save status page data." });
});
module.exports = router;
