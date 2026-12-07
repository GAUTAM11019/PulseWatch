const cors = require("cors");
require("dotenv").config();

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const express = require("express");
const mongoose = require("mongoose");
const cron = require("node-cron");

const Check = require("./models/check");
const Incident = require("./models/incident");
const Monitor = require("./models/Monitor");
const User = require("./models/user");

const checkMonitor = require("./services/monitorChecker");
const validateUrl = require("./utils/validateUrl");
const requireAuth = require("./middleware/auth");

const app = express();
// Render forwards the client IP through one proxy hop for per-client rate limiting.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 5000;

app.use(express.json());
// JSON parser errors can quote input containing a credential.
app.use("/api/monitors", (error, req, res, next) => {
  if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON body" });
  next(error);
});
app.use(cors());

app.get("/", (req, res) => {
  res.send("PulseWatch backend is running");
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected",
  });
});

// Register
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Name, email, and password are required",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Password must contain at least 8 characters",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email is already registered",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });

    res.status(201).json({
      message: "Account created successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    res.status(500).json({
      message: "Registration failed",
      error: error.message,
    });
  }
});

// Login
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.passwordHash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "7d",
      }
    );

    res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    res.status(500).json({
      message: "Login failed",
      error: error.message,
    });
  }
});

const IncidentUpdate = require("./models/incidentUpdate");
const { visibilityError } = require("./utils/statusPage");
const validateWebhookUrl = require("./utils/validateWebhookUrl");
const { fields: requestFields, validateOptions } = require("./utils/requestOptions");

app.use("/api", require("./routes/statusPages"));
const { invalidate } = require("./services/publicStatus");

// Create monitor
app.post("/api/monitors", requireAuth, async (req, res) => {
  try {
    const { name, url, intervalSeconds } = req.body;

    if (!name || !url) {
      return res.status(400).json({
        message: "Name and URL are required",
      });
    }

    try {
      await validateUrl(url);
    } catch (error) {
      return res.status(400).json({
        message: error.message,
      });
    }

    const invalidVisibility = visibilityError(req.body);
    if (invalidVisibility) return res.status(400).json({ message: invalidVisibility });
    const webhook = validateWebhookUrl(req.body.webhookUrl);
    if (!webhook.valid) return res.status(400).json({ message: webhook.error });

    const options = validateOptions(req.body);
    if (options.error) return res.status(400).json({ message: options.error });
    const monitor = await Monitor.create({
      ...options.changes,
      owner: req.userId,
      name: name.trim(),
      webhookUrl: webhook.value,
      publicName: req.body.publicName,
      showOnStatusPage: req.body.showOnStatusPage,
      url,
      intervalSeconds,
      nextCheckAt: new Date(),
    });

    if (monitor.showOnStatusPage) invalidate(req.userId);
    res.status(201).json(monitor);
  } catch (error) {
    res.status(500).json({
      message: "Failed to create monitor",
      error: req.body?.headers !== undefined ? "Monitor write failed" : error.message,
    });
  }
});

// Get all monitors owned by logged-in user
app.get("/api/monitors", requireAuth, async (req, res) => {
  try {
    const monitors = await Monitor.find({
      owner: req.userId,
    }).select("+webhookUrl").sort({ createdAt: -1 });

    res.status(200).json(monitors);
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch monitors",
      error: error.message,
    });
  }
});

// Get one owned monitor
app.get("/api/monitors/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid monitor ID",
      });
    }

    const monitor = await Monitor.findOne({
      _id: id,
      owner: req.userId,
    }).select("+webhookUrl");

    if (!monitor) {
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    res.status(200).json(monitor);
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch monitor",
      error: error.message,
    });
  }
});

// Update owned monitor
app.patch("/api/monitors/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid monitor ID",
      });
    }

    const invalidVisibility = visibilityError(req.body);
    if (invalidVisibility) return res.status(400).json({ message: invalidVisibility });
    const updates = {};
    const allowedUpdates = [
      "name",
      "url",
      "intervalSeconds",
      "isPaused",
      "publicName",
      "showOnStatusPage",
    ];

    for (const field of allowedUpdates) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (req.body.webhookUrl !== undefined) {
      const webhook = validateWebhookUrl(req.body.webhookUrl);
      if (!webhook.valid) return res.status(400).json({ message: webhook.error });
      updates.webhookUrl = webhook.value;
    }

    if (updates.url !== undefined) {
      try {
        await validateUrl(updates.url);
      } catch (error) {
        return res.status(400).json({
          message: error.message,
        });
      }
    }

    const filter = { _id: id, owner: req.userId };
    const advanced = requestFields.some(key => Object.hasOwn(req.body, key));
    if (advanced) {
      const current = await Monitor.findOne(filter).select("method body contentType assertions __v").lean();
      if (!current) return res.status(404).json({ message: "Monitor not found" });
      const options = validateOptions(req.body, current);
      if (options.error) return res.status(400).json({ message: options.error });
      Object.assign(updates, options.changes);
      // Validate and write against the same options revision, including older documents.
      filter.__v = current.__v ?? { $exists: false };
    }
    const monitor = await Monitor.findOneAndUpdate(
      filter,
      advanced ? { $set: updates, $inc: { __v: 1 } } : updates,
      {
        new: true,
        runValidators: true,
      }
    ).select("+webhookUrl");

    if (!monitor) {
      if (advanced) return res.status(409).json({ message: "Monitor changed. Reload and retry." });
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    if (["publicName", "showOnStatusPage", "name"].some(key => key in updates)) invalidate(req.userId);
    res.status(200).json(monitor);
  } catch (error) {
    res.status(500).json({
      message: "Failed to update monitor",
      error: req.body?.headers !== undefined ? "Monitor write failed" : error.message,
    });
  }
});

// Delete owned monitor
app.delete("/api/monitors/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid monitor ID",
      });
    }

    const monitor = await Monitor.findOneAndDelete({
      _id: id,
      owner: req.userId,
    });

    if (!monitor) {
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    invalidate(req.userId);
    await Check.deleteMany({ monitor: id });
    await Incident.deleteMany({ monitor: id });
    await IncidentUpdate.deleteMany({ monitorId: id });

    res.status(200).json({
      message: "Monitor deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to delete monitor",
      error: error.message,
    });
  }
});

// Manually check owned monitor
app.post("/api/monitors/:id/check", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid monitor ID",
      });
    }

    const monitor = await Monitor.findOne({
      _id: id,
      owner: req.userId,
    });

    if (!monitor) {
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    const check = await checkMonitor(id);

    res.status(200).json(check);
  } catch (error) {
    res.status(500).json({
      message: "Failed to check monitor",
      error: error.message,
    });
  }
});

// Check history
app.get("/api/monitors/:id/checks", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const monitor = await Monitor.findOne({
      _id: id,
      owner: req.userId,
    });

    if (!monitor) {
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    const checks = await Check.find({
      monitor: id,
    }).sort({ createdAt: -1 });

    res.status(200).json(checks);
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch check history",
      error: error.message,
    });
  }
});

// Incidents
app.get("/api/monitors/:id/incidents", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;

    const monitor = await Monitor.findOne({
      _id: id,
      owner: req.userId,
    });

    if (!monitor) {
      return res.status(404).json({
        message: "Monitor not found",
      });
    }

    const incidents = await Incident.find({
      monitor: id,
    }).sort({ startedAt: -1 });

    res.status(200).json(incidents);
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch incidents",
      error: error.message,
    });
  }
});

// Automatic scheduler
async function startServer() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    console.log("Connected to MongoDB");

    cron.schedule("* * * * *", async () => {
      try {
        const dueMonitors = await Monitor.find({
          isPaused: false,
          nextCheckAt: {
            $ne: null,
            $lte: new Date(),
          },
        });

        for (const monitor of dueMonitors) {
          await checkMonitor(monitor._id);
          console.log(`Automatically checked: ${monitor.name}`);
        }
      } catch (error) {
        console.error(
          "Automatic check failed:",
          error.message
        );
      }
    });

    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error(
      "MongoDB connection failed:",
      error.message
    );
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
