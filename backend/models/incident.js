const mongoose = require("mongoose");

const incidentSchema = new mongoose.Schema(
  {
    monitor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
    },

    startedAt: {
      type: Date,
      required: true,
    },

    resolvedAt: {
      type: Date,
      default: null,
    },

    status: {
      type: String,
      enum: ["open", "resolved"],
      default: "open",
    },

    postMortem: {
      summary: { type: String, maxlength: 2000 },
      updatedAt: Date,
    },

    failureCount: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
  }
);

incidentSchema.index({ monitor: 1, resolvedAt: -1 });

module.exports = mongoose.model("Incident", incidentSchema);