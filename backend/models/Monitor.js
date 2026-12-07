const mongoose = require("mongoose");

const monitorSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },

    url: {
      type: String,
      required: true,
      trim: true,
    },

    showOnStatusPage: { type: Boolean, default: false },
    publicName: { type: String, trim: true, maxlength: 60 },

    method: { type: String, enum: ["GET", "HEAD", "POST"], default: "GET" },
    headers: { type: [new mongoose.Schema({ name: String, value: String }, { _id: false })], select: false, default: [] },
    headerNames: { type: [String], default: [] },
    body: { type: String, default: "" },
    contentType: { type: String, default: "" },
    assertions: { type: [mongoose.Schema.Types.Mixed], default: [] },

    webhookUrl: {
      type: String,
      default: null,
      trim: true,
      select: false,
      set: value => typeof value === "string" ? value.trim() || null : value,
    },

    intervalSeconds: {
      type: Number,
      default: 60,
    },

    isPaused: {
      type: Boolean,
      default: false,
    },

    currentStatus: {
      type: String,
      enum: ["unknown", "up", "down"],
      default: "unknown",
    },

    consecutiveFailures: {
      type: Number,
      default: 0,
    },

    consecutiveSuccesses: {
      type: Number,
      default: 0,
    },

    lastCheckedAt: {
      type: Date,
      default: null,
    },

    nextCheckAt: {
      type: Date,
      default: null,
    },

    latestResponseTimeMs: {
      type: Number,
      default: null,
    },

    latestStatusCode: {
      type: Number,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, result) {
        delete result.headers;
        result.headersConfigured = Boolean(result.headerNames?.length);
        result.webhookConfigured = Boolean(result.webhookUrl);
        delete result.webhookUrl;
      },
    },
  }
);

monitorSchema.index({ owner: 1, showOnStatusPage: 1, createdAt: 1 });

module.exports = mongoose.model("Monitor", monitorSchema);
