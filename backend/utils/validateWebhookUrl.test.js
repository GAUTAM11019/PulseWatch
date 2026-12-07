const validate = require("./validateWebhookUrl");

test.each(["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"])("allows %s", host => {
  const value = "https://" + host + "/api/webhooks/123/a-B_c";
  expect(validate(" " + value + " ")).toEqual({ valid: true, value });
});
test.each([null, undefined, "", "  "])("clears %p", input => {
  expect(validate(input)).toEqual({ valid: true, value: null });
});
const path = "/api/webhooks/123/token";
test.each([
  123, {}, [], "invalid", "http://discord.com" + path,
  ...["example.org", "localhost", "127.0.0.1", "10.0.0.1", "192.168.1.4", "169.254.169.254",
    "discord.com.evil.com", "evildiscord.com", "user:pass@discord.com", "discord.com:443",
    "discord.com:9443", "%64iscord.com", "evil.com/discord.com"].map(host => "https://" + host + path),
  ...["?x", "#x", "?", "#", "/", "/extra"].map(suffix => "https://discord.com" + path + suffix),
  ...["123/", "abc/token", "123/../123/token"].map(end => "https://discord.com/api/webhooks/" + end),
])("rejects %p", input => {
  expect(validate(input)).toMatchObject({ valid: false, value: null, error: expect.any(String) });
});
