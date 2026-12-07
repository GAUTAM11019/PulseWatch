const request = require("supertest");
const jwt = require("jsonwebtoken");
const dns = require("node:dns").promises;
const Monitor = require("../models/Monitor");
const app = require("../server");

const owner = "000000000000000000000001", other = "000000000000000000000002";
const secret = "request-header-canary";
const originalSecret = process.env.JWT_SECRET;
beforeAll(() => { process.env.JWT_SECRET = "request-options-test"; });
afterAll(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
});
afterEach(() => jest.restoreAllMocks());

test("malformed JSON cannot echo credential text through the parser error", async () => {
  const response = await request(app).post("/api/monitors").type("json")
    .send('{"headers":[{"name":"X-Key","value":' + secret + '}]}').expect(400);
  expect(response.body).toEqual({ message: "Invalid JSON body" });
  expect(response.text).not.toContain(secret);
});

test("header credentials stay write-only through create, edit, list and detail", async () => {
  const base = "/api/monitors";
  let doc;
  jest.spyOn(dns,"lookup").mockResolvedValue([{address:"93.184.216.34"}]);
  jest.spyOn(Monitor,"create").mockImplementation(async fields=>doc=new Monitor({...fields,__v:0}));
  jest.spyOn(Monitor,"find").mockImplementation(()=>({select:()=>({sort:async()=>[doc]})}));
  jest.spyOn(Monitor,"findOne").mockImplementation(filter=>({select:projection=>{
    const owned=String(doc.owner)===filter.owner ? doc : null;
    return projection.includes("__v") ? {lean:async()=>owned?.toObject()} : Promise.resolve(owned);
  }}));
  jest.spyOn(Monitor,"findOneAndUpdate").mockImplementation((filter,update)=>({select:async()=>{
    if (filter.owner!==owner || (filter.__v!==undefined && filter.__v!==doc.__v)) return null;
    Object.assign(doc,update.$set || update);
    if (update.$inc) doc.__v++;
    return doc;
  }}));
  const logs = ["log","warn","error"].map(name=>jest.spyOn(console,name));
  async function call(method,path,body,status,user=owner) {
    const response=await request(app)[method](path).set("Authorization","Bearer "+jwt.sign({userId:user},process.env.JWT_SECRET))
      .send(body).expect(status);
    expect(response.text).not.toContain(secret);
    return response.body;
  }
  const payload={name:"API",url:"https://example.com",headers:[{name:"Authorization",value:secret}]};
  await call("post",base,{...payload,method:"GET",body:"invalid"},400);
  const created=await call("post",base,payload,201);
  const item=base+"/"+created._id;
  expect(created).toMatchObject({headerNames:["Authorization"],headersConfigured:true});
  expect(created).not.toHaveProperty("headers");
  await call("get",base,undefined,200);
  await call("get",item,undefined,200);
  await call("get",item,undefined,404,other);
  await call("patch",item,{headers:[]},404,other);
  await call("patch",item,{body:"invalid"},400);
  await call("patch",item,{method:"POST",body:"request"},200);
  await call("patch",item,{method:"GET"},400);
  expect(doc.headers[0].value).toBe(secret);
  for(const clear of [null,[]]){
    await call("patch",item,{headers:payload.headers},200);
    expect(await call("patch",item,{headers:clear},200)).toMatchObject({headerNames:[],headersConfigured:false});
    expect(doc.headers).toHaveLength(0);
  }
  expect(JSON.stringify(logs.map(spy=>spy.mock.calls))).not.toContain(secret);
});
