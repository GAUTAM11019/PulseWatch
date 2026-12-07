const path = require("node:path");
const threads = require("node:worker_threads");
const { isDeepStrictEqual } = require("node:util");
const { pathParts } = require("../utils/requestOptions");

function matchRegex(pattern, bytes, signal) {
  return new Promise(resolve => {
    if (signal.aborted) return resolve("request deadline exceeded");
    const worker = new threads.Worker(path.join(__dirname, "regexWorker.js"), {
      workerData: { pattern, text: bytes.subarray(0, 100 * 1024).toString("utf8") },
    });
    let done = false;
    const abort = () => finish("request deadline exceeded");
    const timer = setTimeout(() => finish("regex timed out"), 200);
    function finish(result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate().then(() => resolve(result), () => resolve("regex worker failed"));
    }
    worker.once("message", finish);
    worker.once("error", () => finish("regex worker failed"));
    worker.once("exit", () => finish("regex worker failed"));
    signal.addEventListener("abort", abort, { once: true });
  });
}

function jsonMatches(rule, json) {
  let current = json;
  for (const key of pathParts(rule.path)) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, key)) return false;
    current = current[key];
  }
  switch (rule.operator) {
    case "exists": return true;
    case "equals": return isDeepStrictEqual(current, rule.value);
    case "notEquals": return !isDeepStrictEqual(current, rule.value);
    case "gt": return typeof current === "number" && current > rule.value;
    case "lt": return typeof current === "number" && current < rule.value;
    default: return false;
  }
}

async function failureReason(rules, response, elapsedMs, signal) {
  const { statusCode, headers, bytes, bodyTruncated } = response;
  if (!rules.some(r => r.type === "statusCode") && (statusCode < 200 || statusCode >= 300))
    return "HTTP status " + statusCode;
  let text, json;
  for (const r of rules) {
    let pass;
    switch (r.type) {
      case "statusCode":
        pass = r.codes ? r.codes.includes(statusCode) : statusCode >= r.min && statusCode <= r.max;
        break;
      case "maxLatencyMs": pass = elapsedMs <= r.value; break;
      case "header": {
        const name = r.name.toLowerCase();
        const value = Object.hasOwn(headers, name) ? headers[name] : undefined;
        const values = Array.isArray(value) ? value : [value];
        pass = typeof value !== "undefined" && (r.operator === "exists" ||
          values.some(v => r.operator === "equals" ? v === r.value : v.includes(r.value)));
        break;
      }
      case "bodyContains": case "bodyNotContains":
        text ??= bytes.toString("utf8");
        pass = text.includes(r.value) === (r.type === "bodyContains");
        break;
      case "bodyRegex": {
        const result = await matchRegex(r.pattern, bytes, signal);
        if (typeof result === "string") return "Assertion failed: " + result;
        pass = result;
        break;
      }
      case "jsonPath":
        if (bodyTruncated) return "Assertion failed: response too large to evaluate";
        try {
          json ??= JSON.parse(text ??= bytes.toString("utf8"));
          pass = jsonMatches(r, json);
        } catch { pass = false; }
        break;
    }
    if (!pass) return "Assertion failed: " + r.type;
  }
  return null;
}
module.exports = { failureReason };
