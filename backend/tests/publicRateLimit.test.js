const request = require("supertest");
const app = require("../server");

test("the public status limiter counts clients separately behind Render's proxy", async () => {
  // A reserved slug exercises the real limiter without a database lookup.
  const error = jest.spyOn(console, "error");
  try {
    for (const [ip, remaining] of [["192.0.2.1", 59], ["192.0.2.2", 59], ["192.0.2.1", 58]]) {
      const response = await request(app).get("/api/public/status/admin").set("X-Forwarded-For", ip).expect(404);
      expect(response.headers.ratelimit).toMatch(new RegExp("remaining=" + remaining + "(?:,|$)"));
    }
    expect(error).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});
