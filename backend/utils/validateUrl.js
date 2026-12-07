const dns = require("node:dns").promises;

const { isIPv4 } = require("node:net");

function isPrivateIPv4(ip) {
  const parts = ip.split(".").map(Number);

  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return true;
  }

  const [a, b] = parts;

  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function parseTarget(value) {
  let parsedUrl;

  try {
    parsedUrl = new URL(value);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsedUrl.protocol !== "https:") {
    throw new Error("Only HTTPS URLs are allowed");
  }

  if (
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.port
  ) {
    throw new Error("Credentials and custom ports are not allowed");
  }

  const hostname = parsedUrl.hostname.toLowerCase();

  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  ) {
    throw new Error("Private destinations are not allowed");
  }

  if (hostname.startsWith("[") || (isIPv4(hostname) && isPrivateIPv4(hostname))) {
    throw new Error("Private or reserved destinations are not allowed");
  }
  return parsedUrl;
}

async function resolveAddress(hostname) {
  const addresses = await dns.lookup(hostname, {
    all: true,
    family: 4,
  });

  if (
    addresses.length === 0 ||
    addresses.some(({ address }) => isPrivateIPv4(address))
  ) {
    throw new Error("Private or reserved destinations are not allowed");
  }

  return addresses[0].address;
}

async function validateUrl(value) {
  const target = parseTarget(value);
  await resolveAddress(target.hostname);
  return target.toString();
}

module.exports = validateUrl;
module.exports.parseTarget = parseTarget;
module.exports.resolveAddress = resolveAddress;
