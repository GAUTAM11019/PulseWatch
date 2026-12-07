const { spawn } = require("node:child_process");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const net = require("node:net");
const mongoose = require("mongoose");
const User = require("../../models/user");
const Monitor = require("../../models/Monitor");
const Check = require("../../models/check");
const Incident = require("../../models/incident");
const Update = require("../../models/incidentUpdate");
const { publicStatus } = require("../../services/publicStatus");

const assert = require("node:assert/strict");
async function verify() {
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject).listen(0, "127.0.0.1", () => {
      const selected = server.address().port;
      server.close(() => resolve(selected));
    });
  });
  const dbpath = await mkdtemp(path.join(tmpdir(), "pulsewatch-test-"));
  const child = spawn(process.env.PULSEWATCH_TEST_MONGOD, ["--dbpath",dbpath,"--port",String(port),"--bind_ip","127.0.0.1"],
    { windowsHide:true, stdio:"ignore" });
  const exited = new Promise(resolve => { child.once("exit", resolve); child.once("error", resolve); });
  try {
    await mongoose.connect("mongodb://127.0.0.1:" + port + "/status_test", { serverSelectionTimeoutMS:15000 });
    await Promise.all([User,Monitor,Check,Incident,Update].map(model=>model.init()));
    const user = await User.create({name:"Owner",email:"owner@example.invalid",passwordHash:"fixture",
      statusPage:{slug:"sample",isEnabled:true}});
    const base = {owner:user._id,name:"Internal",url:"https://internal.example"};
    const m = await Monitor.create({...base,showOnStatusPage:true,publicName:"API",currentStatus:"up"});
    await Monitor.create(base);
    const today = new Date(); today.setUTCHours(0,0,0,0);
    const yesterday = new Date(+today-86400000);
    await Check.collection.insertMany([[today,"up"],[today,"down"],[yesterday,"up"]].map(([createdAt,status])=>
      ({monitor:m._id,createdAt,status,responseTimeMs:30})));
    const incident = await Incident.create({monitor:m._id,startedAt:yesterday});
    await Update.insertMany(Array.from({length:52},(_,n)=>({monitorId:m._id,incidentId:incident._id,userId:user._id,
      status:"monitoring",message:String(n),createdAt:new Date(+yesterday+n*1000)})));
    const data = await publicStatus("sample");
    assert.equal(data.monitors.length, 1);
    assert.equal(data.monitors[0].name, "API");
    assert.equal(data.monitors[0].uptime90d, 66.67);
    const {days} = data.monitors[0];
    assert.equal(days.length, 90);
    assert.equal(days.at(-1).uptime, 50);
    assert.equal(days.at(-1).checks, 2);
    assert.equal(days.at(-2).uptime, 100);
    assert.equal(days.at(-2).checks, 1);
    assert.equal(days[0].uptime, null);
    assert.equal(days[0].checks, 0);
    const {updates} = data.activeIncidents[0];
    assert.equal(updates.length, 50);
    assert.deepEqual(updates[0], {message:"2",status:"monitoring",createdAt:new Date(+yesterday+2000)});
    assert.equal(updates.at(-1).message, "51");
    assert.deepEqual(data.recentIncidents, []);
  } finally {
    await mongoose.disconnect();
    child.kill();
    await exited;
    await rm(dbpath,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
