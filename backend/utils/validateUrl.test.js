const validateUrl = require("./validateUrl");

describe("validateUrl", () => {
  test("accepts a public HTTPS URL", async () => {
    await expect(
      validateUrl("https://example.com")
    ).resolves.toBe("https://example.com/");
  });

  test("rejects HTTP URLs", async () => {
    await expect(
      validateUrl("http://example.com")
    ).rejects.toThrow("Only HTTPS URLs are allowed");
  });

  test("rejects localhost", async () => {
    await expect(
      validateUrl("https://localhost")
    ).rejects.toThrow("Private destinations are not allowed");
  });

  test("rejects private IP addresses", async () => {
    await expect(
      validateUrl("https://192.168.1.1")
    ).rejects.toThrow(
      "Private or reserved destinations are not allowed"
    );
  });

  test("rejects credentials in URLs", async () => {
    await expect(
      validateUrl("https://user:password@example.com")
    ).rejects.toThrow(
      "Credentials and custom ports are not allowed"
    );
  });
});