const https = require("node:https");
const { parseTarget, resolveAddress } = require("../utils/validateUrl");
const { bodyTypes, deadlineMs } = require("../utils/requestOptions");
const { failureReason } = require("./responseAssertions");

const redirects = new Set([301, 302, 303, 307, 308]);

function connectionOptions(signal) {
  // Keep the original hostname for TLS and Host; pin the connection to validated IPv4.
  return {
      signal,
      agent: false,
      family: 4,
      autoSelectFamily: false,
      lookup(hostname, options, callback) {
        resolveAddress(hostname).then(address => callback(null, address, 4), callback);
      },
  };
}

function requestHeaders(target, signal) {
  return new Promise((resolve, reject) => {
    const req = https.get(target, connectionOptions(signal), response => {
      resolve({ statusCode: response.statusCode, location: response.headers.location });
      response.destroy();
    });
    req.on("error", reject);
  });
}

const byteLimit = 1024 * 1024;
async function readAdvanced(response, readBody) {
  const { statusCode, headers } = response;
  const redirect = redirects.has(statusCode) && headers.location;
  const chunks = [];
  let size = 0, bodyTruncated = false;
  try {
    if (readBody && !redirect) {
      for await (const chunk of response) {
        const retained = chunk.subarray(0, byteLimit - size);
        chunks.push(retained);
        size += retained.length;
        if (size === byteLimit) {
          bodyTruncated = true;
          response.destroy();
          break;
        }
      }
    }
    return { statusCode, headers, bytes: Buffer.concat(chunks, size), bodyTruncated };
  } finally { response.destroy(); }
}

function advancedRequest(target, signal, method, headers, body, readBody) {
  return new Promise((resolve, reject) => {
    const req = https.request(target, { ...connectionOptions(signal), method, headers }, response => {
      readAdvanced(response, readBody).then(resolve, reject);
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function checkAdvanced(target, options, signal, startedAt) {
  const rules = options.assertions || [];
  const readBody = rules.some(r => bodyTypes.has(r.type));
  let method = options.method || "GET", body = options.body || undefined;
  let headers = Object.fromEntries((options.headers || []).map(h => [h.name.toLowerCase(), h.value]));
  if (options.contentType) headers["content-type"] = options.contentType;
  for (let hop = 0; ; hop++) {
    let result;
    try {
      result = await advancedRequest(target, signal, method, { ...headers, "accept-encoding": "identity" }, body, readBody);
    } catch {
      throw new Error(signal.aborted ? "Request timed out" : "Endpoint request failed");
    }
    const location = result.headers.location;
    if (!redirects.has(result.statusCode) || !location) {
      const responseTimeMs = Date.now() - startedAt;
      const errorMessage = await failureReason(rules, result, responseTimeMs, signal);
      return { statusCode: result.statusCode, responseTimeMs, errorMessage,
        ...(readBody && { bodyTruncated: result.bodyTruncated }) };
    }
    if (hop === 20) throw new Error("Too many redirects");
    let next;
    try { next = parseTarget(new URL(location, target)); } catch { throw new Error("Invalid redirect destination"); }
    if (method === "POST" && [301, 302, 303].includes(result.statusCode)) {
      method = "GET";
      body = undefined;
      delete headers["content-type"];
    }
    if (next.origin !== target.origin) {
      if (body !== undefined) throw new Error("Cross-origin POST body redirect blocked");
      headers = {};
    }
    target = next;
  }
}

async function checkEndpoint(url, options, startedAt = Date.now()) {
  const signal = AbortSignal.timeout(deadlineMs);
  let target = parseTarget(url);
  if (options) return checkAdvanced(target, options, signal, startedAt);
  for (let hop = 0; ; hop++) {
    const { statusCode, location } = await requestHeaders(target, signal);
    if (!redirects.has(statusCode) || !location) return statusCode;
    if (hop === 20) throw new Error("Too many redirects");
    target = parseTarget(new URL(location, target));
  }
}

module.exports = checkEndpoint;
