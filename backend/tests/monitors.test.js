const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../server");

describe("Monitor API", () => {
  const originalSecret = process.env.JWT_SECRET;
  let authorization;
  beforeAll(() => {
    process.env.JWT_SECRET = "monitor-api-test-secret";
    authorization = "Bearer " + jwt.sign({ userId: "000000000000000000000001" }, process.env.JWT_SECRET);
  });
  afterAll(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  test("requires a token to create a monitor", async () => {
    await request(app).post("/api/monitors").send({}).expect(401);
  });

  test("rejects a private URL", async () => {
    const response = await request(app)
      .post("/api/monitors")
      .set("Authorization", authorization)
      .send({
        name: "Private Test",
        url: "https://192.168.1.1",
        intervalSeconds: 60,
      });

    expect(response.statusCode).toBe(400);

    expect(response.body.message).toBe(
      "Private or reserved destinations are not allowed"
    );
  });

  test("rejects localhost", async () => {
    const response = await request(app)
      .post("/api/monitors")
      .set("Authorization", authorization)
      .send({
        name: "Local Test",
        url: "https://localhost",
        intervalSeconds: 60,
      });

    expect(response.statusCode).toBe(400);

    expect(response.body.message).toBe(
      "Private destinations are not allowed"
    );
  });
});const Monitor = require("../models/Monitor");
const dns = require("node:dns").promises;

describe("monitor webhook configuration", () => {
  const id = "000000000000000000000001";
  const webhookUrl = "https://discord.com/api/webhooks/123/secret-token";
  let authorization;
  let secret;
  beforeAll(() => {
    secret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "webhook-api-test";
    authorization = "Bearer " + jwt.sign({ userId: id }, process.env.JWT_SECRET);
  });
  afterAll(() => {
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
  });
  beforeEach(() => jest.spyOn(dns, "lookup").mockResolvedValue([{ address: "93.184.216.34" }]));
  afterEach(() => jest.restoreAllMocks());
  test.each(["post", "patch"])("%s rejects invalid webhook", async method => {
    const path = "/api/monitors" + (method === "patch" ? "/" + id : "");
    const res = await request(app)[method](path).set("Authorization", authorization)
      .send({ name: "site", url: "https://example.com", webhookUrl: "bad" }).expect(400);
    expect(res.body.message).toMatch(/Discord/);
  });
  test("create, list, detail and edit expose only the configuration flag", async () => {
    let monitor;
    jest.spyOn(Monitor, "create").mockImplementation(async data => monitor = new Monitor(data));
    jest.spyOn(Monitor, "find").mockReturnValue({ select: () => ({ sort: async () => [monitor] }) });
    jest.spyOn(Monitor, "findOne").mockReturnValue({ select: async () => monitor });
    jest.spyOn(Monitor, "findOneAndUpdate").mockImplementation((_, update) => ({
      select: async () => Object.assign(monitor, update),
    }));
    const base = "/api/monitors";
    const item = base + "/" + id;
    for (const [method, path, body, configured] of [
      ["post", base, { name: "site", url: "https://example.com", webhookUrl }, true],
      ["get", base, undefined, true], ["get", item, undefined, true],
      ["patch", item, { name: "new" }, true], ["patch", item, { webhookUrl: "" }, false],
      ["patch", item, { webhookUrl }, true], ["patch", item, { webhookUrl: null }, false],
    ]) {
      const res = await request(app)[method](path).set("Authorization", authorization)
        .send(body).expect(method === "post" ? 201 : 200);
      const result = Array.isArray(res.body) ? res.body[0] : res.body;
      expect(result.webhookConfigured).toBe(configured);
      expect(result).not.toHaveProperty("webhookUrl");
      expect(res.text).not.toContain("secret-token");
      expect(monitor.webhookUrl).toBe(configured ? webhookUrl : null);
    }
  });
});
