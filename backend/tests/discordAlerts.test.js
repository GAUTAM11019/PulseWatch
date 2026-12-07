const Monitor = require("../models/Monitor");
const Incident = require("../models/incident");
const Check = require("../models/check");
const checkEndpoint = require("../services/checkEndpoint");
const checkMonitor = require("../services/monitorChecker");
const { formatDowntime, sendIncidentOpenedAlert } = require("../services/discordAlerts");
jest.mock("../services/checkEndpoint");

const webhookUrl = "https://discord.com/api/webhooks/123/secret-token";
let monitor, incident, warn;
beforeEach(() => {
  monitor = { _id: "1", name: "@everyone", url: "https://example.org", webhookUrl,
    intervalSeconds: 60, consecutiveFailures: 0, consecutiveSuccesses: 0 };
  incident = null;
  jest.spyOn(Monitor, "findById").mockReturnValue({ select: async () => monitor });
  jest.spyOn(Monitor, "findByIdAndUpdate").mockImplementation(async (_, update) => Object.assign(monitor, update));
  jest.spyOn(Check, "create").mockImplementation(async check => check);
  jest.spyOn(Incident, "findOne").mockImplementation(async () => incident);
  jest.spyOn(Incident, "create").mockImplementation(async data => incident = { ...data, save: jest.fn() });
  jest.spyOn(Incident, "findOneAndUpdate").mockImplementation(async (_, update) =>
    incident?.status === "open" ? Object.assign(incident, update) : null);
  jest.spyOn(global, "fetch").mockResolvedValue({ ok: true });
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test.each(["HTTP failure", "network error"])("persists incident transitions after %s checks", async failure => {
  monitor.currentStatus = "up";
  monitor.webhookUrl = null;
  if (failure === "HTTP failure") checkEndpoint.mockResolvedValue(503);
  else checkEndpoint.mockRejectedValue(new Error("Connection lost"));

  for (const count of [1, 2]) {
    await checkMonitor("1");
    expect(monitor).toMatchObject({ currentStatus: "up", consecutiveFailures: count });
    expect(incident).toBeNull();
  }
  await checkMonitor("1");
  expect(monitor.currentStatus).toBe("down");
  expect(incident).toMatchObject({ status: "open", failureCount: 3 });
  const opened = incident;
  await checkMonitor("1");
  expect(Incident.create).toHaveBeenCalledTimes(1);
  expect(incident).toBe(opened);
  expect(incident.failureCount).toBe(4);
  expect(incident.save).toHaveBeenCalledTimes(1);

  checkEndpoint.mockResolvedValue(200);
  await checkMonitor("1");
  expect(monitor).toMatchObject({ currentStatus: "down", consecutiveSuccesses: 1, consecutiveFailures: 0 });
  expect(incident.status).toBe("open");
  expect(Incident.findOneAndUpdate).not.toHaveBeenCalled();
  checkEndpoint.mockResolvedValueOnce(503);
  await checkMonitor("1");
  expect(monitor).toMatchObject({ currentStatus: "down", consecutiveSuccesses: 0 });
  await checkMonitor("1");
  expect(incident.status).toBe("open");
  expect(monitor.currentStatus).toBe("down");
  await checkMonitor("1");
  expect(monitor).toMatchObject({ currentStatus: "up", consecutiveSuccesses: 2 });
  expect(incident).toMatchObject({ status: "resolved", resolvedAt: expect.any(Date) });
  expect(Incident.findOneAndUpdate).toHaveBeenCalledTimes(1);
});

test.each([45, 252, 7500, 97200, -1].map((seconds, i) =>
  [seconds, ["45s", "4m 12s", "2h 5m", "1d 3h", "0s"][i]]))("formats %i seconds", (seconds, expected) => {
  expect(formatDowntime(0, seconds * 1000)).toBe(expected);
});
test("missing timestamp", () => expect(formatDowntime(new Date(), null)).toBe("unknown"));

test.each(["ok", "500", "429", "network", "timeout"])("records transitions with %s delivery", async mode => {
  jest.useFakeTimers();
  if (mode === "network") fetch.mockRejectedValue(new Error(webhookUrl));
  if (mode === "500" || mode === "429") fetch.mockResolvedValue({ ok: false, status: Number(mode) });
  if (mode === "timeout") fetch.mockImplementation((_, { signal }) => new Promise((resolve, reject) =>
    signal.addEventListener("abort", () => reject(signal.reason))));
  checkEndpoint.mockResolvedValue(503);
  for (const expected of [0, 0, 1, 1]) {
    expect((await checkMonitor("1")).status).toBe("down");
    expect(fetch).toHaveBeenCalledTimes(expected);
  }
  expect(incident.status).toBe("open");
  checkEndpoint.mockResolvedValue(200);
  for (const expected of [1, 2, 2]) {
    expect((await checkMonitor("1")).status).toBe("up");
    expect(fetch).toHaveBeenCalledTimes(expected);
  }
  expect(incident.status).toBe("resolved");
  expect(Check.create).toHaveBeenCalledTimes(7);
  for (const [i, [url, options]] of fetch.mock.calls.entries()) {
    expect(url).toBe(webhookUrl);
    expect(options).toMatchObject({ method: "POST", redirect: "error", headers: { "Content-Type": "application/json" } });
    const payload = JSON.parse(options.body);
    expect(payload).toMatchObject({ username: "PulseWatch", allowed_mentions: { parse: [] } });
    const [embed] = payload.embeds;
    expect(embed.title).toBe((i ? "🟢 Monitor Recovered: " : "🔴 Monitor Down: ") + monitor.name);
    expect(embed.color).toBe(i ? 5763719 : 15548997);
    expect(new Date(embed.timestamp).toISOString()).toBe(embed.timestamp);
    expect(embed.fields).toEqual([{ name: "URL", value: monitor.url }, ...(i
      ? [{ name: "Downtime", value: "0s" }, { name: "Response Time", value: "0 ms" }]
      : [{ name: "Failures", value: "3 consecutive" }, { name: "Status / Error", value: "503" }])]);
  }
  await jest.advanceTimersByTimeAsync(5000);
  expect(warn).toHaveBeenCalledTimes(mode === "ok" ? 0 : 2);
  expect(JSON.stringify(warn.mock.calls)).not.toContain("secret-token");
});

test.each([null, "https://example.org"])("skips delivery for %p", async url => {
  await sendIncidentOpenedAlert({ webhookUrl: url }, {}, {});
  expect(fetch).not.toHaveBeenCalled();
});
test("endpoint exception opens an incident and truncates embed text", async () => {
  monitor.consecutiveFailures = 2;
  monitor.name = "n".repeat(300);
  checkEndpoint.mockRejectedValueOnce(new Error("e".repeat(2000)));
  await checkMonitor("1");
  const [embed] = JSON.parse(fetch.mock.calls[0][1].body).embeds;
  expect(embed.title).toHaveLength(256);
  expect(embed.fields[2].value).toBe("e".repeat(1023) + "…");
});
