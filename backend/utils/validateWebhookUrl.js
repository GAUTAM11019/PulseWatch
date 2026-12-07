const hosts = new Set(["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"]);
const webhookPath = /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/;

function validateWebhookUrl(input) {
  if (input == null || (typeof input === "string" && !input.trim())) {
    return { valid: true, value: null };
  }
  const invalid = { valid: false, value: null, error: "Enter a valid HTTPS Discord webhook URL." };
  if (typeof input !== "string") return invalid;
  const raw = input.trim();
  try {
    const url = new URL(raw);
    // Compare the original authority and path too: URL normalizes :443 and dot segments.
    const parts = /^https:\/\/([a-z.]+)(\/[^?#]*)$/i.exec(raw);
    if (!parts || parts[1].toLowerCase() !== url.hostname || !hosts.has(url.hostname) ||
        parts[2] !== url.pathname || !webhookPath.test(url.pathname)) return invalid;
    return { valid: true, value: url.href };
  } catch {
    return invalid;
  }
}

module.exports = validateWebhookUrl;
