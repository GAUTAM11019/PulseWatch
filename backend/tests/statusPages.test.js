const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../server");
const User = require("../models/user");
const Monitor = require("../models/Monitor");
const Incident = require("../models/incident");
const Update = require("../models/incidentUpdate");
const Check = require("../models/check");
const { overall, invalidate } = require("../services/publicStatus");

const owner = "000000000000000000000001", other = "000000000000000000000002";
const monitorId = "000000000000000000000003", incidentId = "000000000000000000000004";
const base = "/api/monitors/" + monitorId + "/incidents/" + incidentId;
const secret = process.env.JWT_SECRET;
beforeAll(() => { process.env.JWT_SECRET = "status-test"; });
afterAll(() => { if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret; });
afterEach(() => { invalidate(owner); jest.restoreAllMocks(); });
const auth = (req, user = owner) => req.set("Authorization", "Bearer " + jwt.sign({ userId: user }, process.env.JWT_SECRET));
const lean = value => ({ select: () => ({ lean: async () => value, sort: () => ({ lean: async () => value }) }) });
const user = { _id: owner, statusPage: { slug: "example", isEnabled: true } };
const publicGet = () => request(app).get("/api/public/status/EXAMPLE");
const put = body => auth(request(app).put("/api/status-page")).send(body);

test.each(["api","admin","login","register","dashboard","status","www","app","settings","pulsewatch","a","x--y","-bad","a".repeat(31)])("rejects slug %s", async slug => {
  jest.spyOn(User, "findById").mockReturnValue(lean(user));
  await put({ slug }).expect(400);
});
test("normalizes slug, rejects duplicates, and leaves cleared slug absent", async () => {
  jest.spyOn(User, "findById").mockReturnValue(lean(user));
  const save = jest.spyOn(User, "updateOne").mockResolvedValue({});
  expect((await put({ slug: "  New-Team " }).expect(200)).body.slug).toBe("new-team");
  save.mockRejectedValueOnce(Object.assign(new Error(), { code: 11000 }));
  await put({ slug: "taken" }).expect(409);
  await put({ slug: "" }).expect(400);
  await put({ slug: "", isEnabled: false }).expect(200);
  expect(save.mock.lastCall[1].$set.statusPage).not.toHaveProperty("slug");
});
test.each([["get","/api/status-page"],["put","/api/status-page"],["get",base+"/updates"],["post",base+"/updates"],["patch",base+"/postmortem"]])("%s %s requires login", async (method,path) => {
  await request(app)[method](path).expect(401);
});
test.each([["get","updates"],["post","updates"],["patch","postmortem"]])("%s rejects cross-owner access and mismatched incidents", async (method,path) => {
  const exists = jest.spyOn(Monitor,"exists").mockImplementation(async q => q.owner === owner && q._id === monitorId);
  const find = jest.spyOn(Incident,"findOne").mockResolvedValue(null);
  await auth(request(app)[method](base+"/"+path),other).expect(404);
  expect(find).not.toHaveBeenCalled();
  await auth(request(app)[method](base+"/"+path)).expect(404);
  expect(find).toHaveBeenCalledWith({ _id:incidentId, monitor:monitorId });
  await auth(request(app)[method](base.replace(incidentId,"bad")+"/"+path)).expect(400);
  expect(exists).toHaveBeenCalledTimes(2);
});
test("commentary and post-mortem rules preserve automatic state", async () => {
  const incident = Object.freeze({ _id:incidentId, status:"open", resolvedAt:null });
  jest.spyOn(Monitor,"exists").mockResolvedValue(true);
  const find = jest.spyOn(Incident,"findOne").mockResolvedValue(incident);
  const save = jest.spyOn(Incident,"updateOne").mockResolvedValue({});
  jest.spyOn(Update,"create").mockImplementation(async data=>data);
  const post = status=>auth(request(app).post(base+"/updates")).send({status,message:"  Owner update  "});
  const patch = summary=>auth(request(app).patch(base+"/postmortem")).send({summary});
  for (const status of ["investigating","identified","monitoring"]) await post(status).expect(201);
  await post("resolved").expect(400);
  await patch("summary").expect(400);
  expect(save).not.toHaveBeenCalled();
  find.mockResolvedValue({ ...incident, status:"resolved", resolvedAt:new Date() });
  await post("investigating").expect(400);
  await post("resolved").expect(201);
  await patch("  cause  ").expect(200);
  expect(save.mock.lastCall[1]).toEqual({ $set:{postMortem:{summary:"cause",updatedAt:expect.any(Date)}} });
  await patch("").expect(200);
});
test.each([[["up"],"operational"],[["up","unknown"],"operational"],[["down","unknown"],"partial_outage"],
  [["down","down"],"major_outage"],[["unknown"],"no_data"]])("overall %j = %s", (statuses, result) => {
  expect(overall(statuses.map(currentStatus=>({currentStatus})))).toBe(result);
});
test("unknown, disabled and empty pages have identical 404 bodies", async () => {
  const users = [{...user,statusPage:{slug:"disabled",isEnabled:false}},user];
  jest.spyOn(User,"findOne").mockImplementation(q=>lean(users.find(u=>u.statusPage.slug===q["statusPage.slug"] && u.statusPage.isEnabled===q["statusPage.isEnabled"])));
  jest.spyOn(Monitor,"find").mockReturnValue(lean([]));
  for(const slug of ["missing","disabled","example"]) {
    const res=await request(app).get("/api/public/status/"+slug).expect(404);
    expect(res.body).toEqual({message:"Status page not found"});
  }
});
test("public projection, UTC daily counts, cache and write invalidation", async () => {
  jest.spyOn(User,"findOne").mockReturnValue(lean(user));
  const monitors=[{_id:monitorId,owner,name:"internal",publicName:"API",currentStatus:"up",showOnStatusPage:true,url:"secret",
    method:"POST",headers:[{name:"Authorization",value:"private-header"}],headerNames:["Authorization"],
    body:"private-request",assertions:[{type:"bodyContains",value:"private-assertion"}]},
    {_id:other,owner,name:"private",showOnStatusPage:false}];
  jest.spyOn(Monitor,"find").mockImplementation(q=>lean(monitors.filter(m=>m.owner===q.owner && m.showOnStatusPage===q.showOnStatusPage)));
  const now = new Date(), today=now.toISOString().slice(0,10);
  const yesterday=new Date(+now-86400000).toISOString().slice(0,10);
  const checks = [[today,"up"],[today,"down"],[yesterday,"up"]];
  const aggregate=jest.spyOn(Check,"aggregate").mockImplementation(async ([match,group])=>{
    expect(match.$match.monitor.$in).toEqual([monitorId]);
    expect(match.$match.createdAt.$gte.toISOString()).toMatch(/T00:00:00.000Z$/);
    expect(group.$group.success.$sum.$cond).toEqual([{ $eq:["$status","up"] },1,0]);
    expect(group.$group._id.date.$dateToString.timezone).toBe("UTC");
    return [today,yesterday].map(date=>({ _id:{monitor:monitorId,date},total:checks.filter(c=>c[0]===date).length,
      success:checks.filter(c=>c[0]===date&&c[1]==="up").length }));
  });
  jest.spyOn(Incident,"aggregate").mockImplementation(async pipeline=>{
    const lookup=pipeline.at(-1).$lookup;
    expect(lookup.pipeline[1]).toEqual({$limit:50});
    expect(lookup.pipeline[2].$project).toEqual({_id:0,status:1,message:1,createdAt:1});
    return [{_id:incidentId,monitor:monitorId,startedAt:now,resolvedAt:now,updates:[{status:"identified",message:"Working on it",createdAt:now}]}];
  });
  const res=await publicGet().expect(200);
  expect(res.headers["cache-control"]).toBe("public, max-age=30");
  expect(res.headers.ratelimit).toBeDefined();
  const [m]=res.body.monitors;
  expect(Object.keys(m).sort()).toEqual(["days","name","status","uptime90d"]);
  expect(res.text).not.toMatch(/private-header|private-request|private-assertion/);
  expect(res.body.monitors).toHaveLength(1);
  expect(m.name).toBe("API");
  expect(m.days).toHaveLength(90);
  expect(m.days.at(-1)).toEqual({date:today,uptime:50,checks:2});
  expect(m.days.at(-2)).toEqual({date:yesterday,uptime:100,checks:1});
  expect(m.days[0]).toMatchObject({uptime:null,checks:0});
  expect(m.uptime90d).toBe(66.67);
  expect(res.text).not.toMatch(/"(url|webhook[^"]*|_id|userId|email|statusCode|errorMessage|intervalSeconds|isPaused)"|internal|secret/);
  await publicGet().expect(200);
  expect(aggregate).toHaveBeenCalledTimes(1);
  jest.spyOn(Monitor,"exists").mockResolvedValue(true);
  jest.spyOn(Incident,"findOne").mockResolvedValue({resolvedAt:null});
  jest.spyOn(Update,"create").mockImplementation(async x=>x);
  await auth(request(app).post(base+"/updates")).send({status:"identified",message:"Checking"}).expect(201);
  await publicGet().expect(200);
  expect(aggregate).toHaveBeenCalledTimes(2);
  jest.spyOn(Monitor,"findOneAndUpdate").mockImplementation((q,fields)=>({select:async()=>Object.assign(monitors[0],fields)}));
  await auth(request(app).patch("/api/monitors/"+monitorId)).send({showOnStatusPage:false}).expect(200);
  await publicGet().expect(404);
});
