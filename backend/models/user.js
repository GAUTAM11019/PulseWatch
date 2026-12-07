const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    statusPage: {
      slug: { type: String, lowercase: true, trim: true,
        set: value => value == null || value.trim() === "" ? undefined : value.trim().toLowerCase(),
        validate: require("../utils/statusPage").validSlug },
      title: { type: String, trim: true, maxlength: 80 },
      description: { type: String, trim: true, maxlength: 280 },
      isEnabled: { type: Boolean, default: false },
    },

    passwordHash: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.index({ "statusPage.slug": 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("User", userSchema);