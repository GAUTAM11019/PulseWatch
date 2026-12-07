const mongoose = require("mongoose");

const checkSchema = new mongoose.Schema(
  {
    monitor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
    },
    status: {
      type: String,
      enum: ["up", "down"],
      required: true,
    },
    statusCode: {
      type: Number,
      default: null,
    },
    responseTimeMs: {
      type: Number,
      required: true,
    },
    bodyTruncated: Boolean,
    errorMessage: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

checkSchema.index({ monitor: 1, createdAt: -1 });

module.exports = mongoose.model("Check", checkSchema);
