const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const path = require("node:path");

// Run the real driver outside Jest's VM and only against a temporary localhost database.
const integration = process.env.PULSEWATCH_TEST_MONGOD ? test : test.skip;
integration("aggregates real UTC checks and bounds each public incident timeline", async () => {
  await promisify(execFile)(process.execPath, [path.join(__dirname, "fixtures/verifyStatusMongo.js")],
    { windowsHide: true, timeout: 40000 });
}, 45000);
