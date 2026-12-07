const validateWebhookUrl = require("../utils/validateWebhookUrl");

function formatDowntime(start, end) {
  if (start == null || end == null) return "unknown";
  const seconds = Math.max(0, Math.floor((new Date(end) - new Date(start)) / 1000));
  if (!Number.isFinite(seconds)) return "unknown";
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  if (minutes) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

function truncate(text, limit) {
  const value = String(text);
  return value.length > limit ? value.slice(0, limit - 1) + "…" : value;
}

async function sendAlert(monitor, incident, check, resolved) {
  let timer;
  let destination;
  try {
    const { value } = validateWebhookUrl(monitor.webhookUrl);
    if (!value) return;
    destination = value.slice(8, value.lastIndexOf("/") + 1) + "***";
    const field = (name, text) => ({ name, value: truncate(text, 1024) });
    const fields = [field("URL", monitor.url)];
    if (resolved) {
      fields.push(field("Downtime", formatDowntime(incident.startedAt, incident.resolvedAt)),
        field("Response Time", `${check.responseTimeMs} ms`));
    } else {
      fields.push(field("Failures", "3 consecutive"),
        field("Status / Error", check.statusCode ?? check.errorMessage ?? "unknown"));
    }
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(value, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify({
        username: "PulseWatch",
        allowed_mentions: { parse: [] },
        embeds: [{
          title: truncate((resolved ? "🟢 Monitor Recovered: " : "🔴 Monitor Down: ") + monitor.name, 256),
          color: resolved ? 5763719 : 15548997,
          fields,
          timestamp: new Date().toISOString(),
        }],
      }),
    });
    if (!response.ok) console.warn("Discord alert failed", destination, response.status);
  } catch (error) {
    console.warn("Discord alert failed", destination, error?.name === "AbortError" ? "AbortError" : "DeliveryError");
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  formatDowntime,
  sendIncidentOpenedAlert: (monitor, incident, check) => sendAlert(monitor, incident, check, false),
  sendIncidentResolvedAlert: (monitor, incident, check) => sendAlert(monitor, incident, check, true),
};
