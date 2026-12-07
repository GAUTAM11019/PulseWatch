const { validateHeaderName, validateHeaderValue } = require("node:http");
const fields = ["method", "headers", "body", "contentType", "assertions"];
const bodyTypes = new Set(["bodyContains", "bodyNotContains", "bodyRegex", "jsonPath"]);
const forbidden = /^(?:host|content-length|transfer-encoding|connection|upgrade|accept-encoding|proxy-.*)$/i;
const unsafeKeys = new Set(["__proto__", "prototype", "constructor"]);
const deadlineMs = 5000;

function pathParts(path) {
  if (typeof path !== "string" || !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[\d+\])*$/.test(path)) return null;
  const parts = path.match(/[\w$]+/g);
  return parts.some(key => unsafeKeys.has(key)) ? null : parts;
}
function headerName(name) {
  try { validateHeaderName(name); return typeof name === "string"; } catch { return false; }
}
function headerValue(value) {
  if (typeof value !== "string" || value.length > 500) return false;
  try { validateHeaderValue("header", value); return true; } catch { return false; }
}
function statusValue(n) { return Number.isInteger(n) && n >= 100 && n <= 599; }
function assertionError(a) {
  if (!a || typeof a !== "object") return "Invalid assertion";
  switch (a.type) {
    case "statusCode": {
      const list = Array.isArray(a.codes) && a.codes.length && a.codes.every(statusValue);
      const range = statusValue(a.min) && statusValue(a.max) && a.min <= a.max;
      return (list && a.min === undefined && a.max === undefined) || (range && a.codes === undefined)
        ? null : "Provide status codes or one ordered HTTP status range";
    }
    case "bodyContains": case "bodyNotContains":
      return typeof a.value === "string" && a.value.length ? null : "Provide a nonempty substring";
    case "bodyRegex":
      if (typeof a.pattern !== "string" || !a.pattern.length || a.pattern.length > 200) return "Regex must be 1–200 characters";
      try { new RegExp(a.pattern); return null; } catch { return "Invalid regex pattern"; }
    case "jsonPath":
      if (!pathParts(a.path)) return "Invalid JSON path";
      if (a.operator === "exists") return null;
      if (["gt", "lt"].includes(a.operator)) return Number.isFinite(a.value) ? null : "Numeric comparison requires a number";
      return ["equals", "notEquals"].includes(a.operator) && Object.hasOwn(a, "value") ? null : "Invalid JSON comparison";
    case "header":
      if (!headerName(a.name)) return "Invalid response header name";
      return a.operator === "exists" || (["equals","contains"].includes(a.operator) && typeof a.value === "string")
        ? null : "Invalid response header comparison";
    case "maxLatencyMs":
      return Number.isInteger(a.value) && a.value >= 100 && a.value <= deadlineMs ? null : "Latency must be 100–5000 ms";
    default: return "Unknown assertion type";
  }
}
function validateOptions(input, previous = {}) {
  const changes = Object.fromEntries(fields.filter(k => Object.hasOwn(input, k)).map(k => [k,input[k]]));
  if (changes.headers === null) changes.headers = [];
  if (changes.headers !== undefined) {
    const headers = changes.headers;
    if (!Array.isArray(headers) || headers.length > 10) return { error: "Use at most 10 request headers" };
    const names = new Set();
    for (const h of headers) {
      if (!h || !headerName(h.name) || forbidden.test(h.name)) return { error: "Invalid or forbidden request header name" };
      if (!headerValue(h.value)) return { error: "Invalid request header value (maximum 500 characters)" };
      const name = h.name.toLowerCase();
      if (names.has(name)) return { error: "Duplicate request header name" };
      names.add(name);
    }
    changes.headerNames = headers.map(h => h.name);
  }
  const config = { method:"GET", body:"", contentType:"", assertions:[], ...previous, ...changes };
  if (!["GET","HEAD","POST"].includes(config.method)) return { error:"Method must be GET, HEAD or POST" };
  if (typeof config.body !== "string" || Buffer.byteLength(config.body) > 2048) return { error:"Request body must be text up to 2 KiB" };
  if (!headerValue(config.contentType)) return { error:"Invalid content type" };
  if (config.method !== "POST" && (config.body || config.contentType)) return { error:"Body and content type require POST" };
  if (!Array.isArray(config.assertions) || config.assertions.length > 5) return { error:"Use at most five assertions" };
  for (const a of config.assertions) {
    const error = assertionError(a);
    if (error) return { error };
    if (config.method === "HEAD" && bodyTypes.has(a.type)) return { error:"HEAD cannot use body assertions" };
  }
  return { changes };
}
module.exports = { fields, validateOptions, pathParts, bodyTypes, deadlineMs };
