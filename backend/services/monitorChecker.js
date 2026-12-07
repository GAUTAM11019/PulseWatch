const Check = require("../models/check");
const Monitor = require("../models/Monitor");
const Incident = require("../models/incident");

const checkEndpoint = require("./checkEndpoint");

const { sendIncidentOpenedAlert, sendIncidentResolvedAlert } = require("./discordAlerts");

async function checkMonitor(monitorId) {
  const startTime = Date.now();

  const monitor = await Monitor.findById(monitorId).select("+webhookUrl +headers");

  if (!monitor || monitor.isPaused) {
    return null;
  }

  try {
    const advanced = (monitor.method && monitor.method !== "GET") || monitor.headers?.length || monitor.assertions?.length;
    const result = advanced ? await checkEndpoint(monitor.url, monitor, startTime) : await checkEndpoint(monitor.url);
    const statusCode = advanced ? result.statusCode : result;
    const responseTimeMs = advanced ? result.responseTimeMs : Date.now() - startTime;
    const isSuccessful = advanced ? !result.errorMessage : statusCode >= 200 && statusCode < 300;
    const resultStatus = isSuccessful ? "up" : "down";

    const check = await Check.create({
      monitor: monitor._id,
      status: resultStatus,
      statusCode,
      responseTimeMs,
      ...(advanced && result.bodyTruncated !== undefined && { bodyTruncated: result.bodyTruncated }),
      errorMessage: advanced ? result.errorMessage : isSuccessful
        ? null
        : `HTTP status ${statusCode}`,
    });

    let consecutiveFailures = isSuccessful
      ? 0
      : monitor.consecutiveFailures + 1;

    let consecutiveSuccesses = isSuccessful
      ? monitor.consecutiveSuccesses + 1
      : 0;

    let currentStatus = monitor.currentStatus;

    if (!isSuccessful && consecutiveFailures >= 3) {
      currentStatus = "down";
    }

    if (isSuccessful && consecutiveSuccesses >= 2) {
      currentStatus = "up";
    }

    await Monitor.findByIdAndUpdate(monitor._id, {
      currentStatus,
      consecutiveFailures,
      consecutiveSuccesses,
      lastCheckedAt: new Date(),
      nextCheckAt: new Date(
        Date.now() + monitor.intervalSeconds * 1000
      ),
      latestResponseTimeMs: responseTimeMs,
      latestStatusCode: statusCode,
    });

    if (!isSuccessful && consecutiveFailures >= 3) {
      const openIncident = await Incident.findOne({
        monitor: monitor._id,
        status: "open",
      });

      if (!openIncident) {
        const incident = await Incident.create({
          monitor: monitor._id,
          startedAt: new Date(),
          status: "open",
          failureCount: consecutiveFailures,
        });
        if (monitor.webhookUrl) sendIncidentOpenedAlert(monitor, incident, check).catch(() => {});
      } else {
        openIncident.failureCount = consecutiveFailures;
        await openIncident.save();
      }
    }

    if (isSuccessful && consecutiveSuccesses >= 2) {
      const incident = await Incident.findOneAndUpdate(
        {
          monitor: monitor._id,
          status: "open",
        },
        {
          status: "resolved",
          resolvedAt: new Date(),
        },
        { new: true }
      );
      if (incident && monitor.webhookUrl) sendIncidentResolvedAlert(monitor, incident, check).catch(() => {});
    }

    return check;
  } catch (error) {
    const responseTimeMs = Date.now() - startTime;
    const failureCount = monitor.consecutiveFailures + 1;

    const check = await Check.create({
      monitor: monitor._id,
      status: "down",
      statusCode: null,
      responseTimeMs,
      errorMessage:
        error.name === "AbortError"
          ? "Request timed out"
          : error.message,
    });

    const currentStatus =
      failureCount >= 3 ? "down" : monitor.currentStatus;

    await Monitor.findByIdAndUpdate(monitor._id, {
      currentStatus,
      consecutiveFailures: failureCount,
      consecutiveSuccesses: 0,
      lastCheckedAt: new Date(),
      nextCheckAt: new Date(
        Date.now() + monitor.intervalSeconds * 1000
      ),
      latestResponseTimeMs: responseTimeMs,
      latestStatusCode: null,
    });

    if (failureCount >= 3) {
      const openIncident = await Incident.findOne({
        monitor: monitor._id,
        status: "open",
      });

      if (!openIncident) {
        const incident = await Incident.create({
          monitor: monitor._id,
          startedAt: new Date(),
          status: "open",
          failureCount,
        });
        if (monitor.webhookUrl) sendIncidentOpenedAlert(monitor, incident, check).catch(() => {});
      } else {
        openIncident.failureCount = failureCount;
        await openIncident.save();
      }
    }

    return check;
  }
}

module.exports = checkMonitor;
