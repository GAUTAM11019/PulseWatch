const mongoose = require("mongoose");
const incidentUpdateSchema = new mongoose.Schema({
  incidentId: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", required: true },
  monitorId: { type: mongoose.Schema.Types.ObjectId, ref: "Monitor", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  status: { type: String, enum: ["investigating", "identified", "monitoring", "resolved"], required: true },
  message: { type: String, trim: true, required: true, maxlength: 1000 },
}, { timestamps: true });
incidentUpdateSchema.index({ incidentId: 1, createdAt: 1 });
module.exports = mongoose.model("IncidentUpdate", incidentUpdateSchema);
