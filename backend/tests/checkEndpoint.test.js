const dns = require("node:dns").promises;
const https = require("node:https");
const { EventEmitter } = require("node:events");
const checkEndpoint = require("../services/checkEndpoint");

afterEach(() => jest.restoreAllMocks());

function simulateRequests(responses) {
  return jest.spyOn(https, "get").mockImplementation((url, options, respond) => {
    const request = new EventEmitter();
    options.lookup(url.hostname, {}, (error, address) => {
      if (error) return request.emit("error", error);
      expect(address).toBe("93.184.216.34");
      respond({ ...responses.shift(), destroy() {} });
    });
    return request;
  });
}

test("checks each redirect destination under one deadline", async () => {
  const lookup = jest.spyOn(dns, "lookup").mockResolvedValue([{ address: "93.184.216.34" }]);
  const get = simulateRequests([
    { statusCode: 302, headers: { location: "/health" } },
    { statusCode: 204, headers: {} },
  ]);
  await expect(checkEndpoint("https://service.example")).resolves.toBe(204);
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(get.mock.calls[1][0].pathname).toBe("/health");
  expect(get.mock.calls[1][1].signal).toBe(get.mock.calls[0][1].signal);
});

test("rejects a redirect hostname with a private DNS answer", async () => {
  jest.spyOn(dns, "lookup")
    .mockResolvedValueOnce([{ address: "93.184.216.34" }])
    .mockResolvedValueOnce([{ address: "10.0.0.1" }]);
  simulateRequests([{ statusCode: 301, headers: { location: "https://other.example" } }]);
  await expect(checkEndpoint("https://service.example")).rejects.toThrow("Private or reserved");
});
