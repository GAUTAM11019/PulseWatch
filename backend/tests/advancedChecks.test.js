const https = require("node:https");
const dns = require("node:dns").promises;
const { Readable } = require("node:stream");
const { EventEmitter } = require("node:events");
const threads = require("node:worker_threads");
const checkEndpoint = require("../services/checkEndpoint");
const { failureReason } = require("../services/responseAssertions");
const { validateOptions } = require("../utils/requestOptions");
const checkMonitor = require("../services/monitorChecker");
const Monitor = require("../models/Monitor");
const Check = require("../models/check");
const Incident = require("../models/incident");

const target = "https://service.example";
const secret = "private-test-token";
const post = { method:"POST", body:"payload", headers:[{ name:"Authorization", value:secret }], contentType:"text/plain" };
afterEach(() => jest.restoreAllMocks());

function simulate(sequence) {
  const calls = [], responses = [];
  jest.spyOn(dns, "lookup").mockResolvedValue([{ address:"93.184.216.34" }]);
  jest.spyOn(https, "request").mockImplementation((url, options, receive) => {
    const req = new EventEmitter();
    req.end = body => {
      calls.push({ url, ...options, body });
      options.lookup(url.hostname, {}, error => {
        if (error) return req.emit("error", error);
        const { statusCode = 200, headers = {}, chunks = [] } = sequence.shift();
        const res = Object.assign(Readable.from(chunks), { statusCode, headers });
        responses.push(res);
        receive(res);
      });
    };
    return req;
  });
  return { calls, responses };
}

test.each([301,302,303,307,308])("same-origin POST redirect %i", async statusCode => {
  const {calls} = simulate([{statusCode,headers:{location:"/next"}},{}]);
  await checkEndpoint(target,post);
  const keep = statusCode >= 307;
  expect(calls[1]).toMatchObject({method:keep?"POST":"GET",body:keep?"payload":undefined,signal:calls[0].signal});
  expect(calls[1].headers.authorization).toBe(secret);
  expect(calls[1].headers["content-type"]).toBe(keep?"text/plain":undefined);
});
test.each([301,302,303,307,308])("cross-origin POST redirect %i", async statusCode => {
  const {calls} = simulate([{statusCode,headers:{location:"https://other.example/"}},{}]);
  const check = checkEndpoint(target,post);
  if (statusCode >= 307) {
    await expect(check).rejects.toThrow("Cross-origin POST body redirect blocked");
    expect(calls).toHaveLength(1);
  } else {
    await check;
    expect(calls[1]).toMatchObject({method:"GET",body:undefined});
    expect(calls[1].headers).toEqual({"accept-encoding":"identity"});
  }
});
test("advanced redirects validate DNS again and never restore dropped secrets", async () => {
  const {calls} = simulate([{statusCode:307,headers:{location:"https://other.example"}},
    {statusCode:308,headers:{location:target}},{}]);
  await checkEndpoint(target,{method:"HEAD",headers:post.headers});
  expect(dns.lookup).toHaveBeenCalledTimes(3);
  expect(calls[2].headers).toEqual({"accept-encoding":"identity"});
  expect(calls[2].signal).toBe(calls[0].signal);
});
test("body cap destroys the stream and reports truncated JSON safely", async () => {
  const cap = 1024*1024;
  const {responses} = simulate([{chunks:[Buffer.alloc(cap-3,32),Buffer.from("   SECRET")]}]);
  const result = await checkEndpoint(target,{assertions:[{type:"jsonPath",path:"ok",operator:"exists"}]});
  expect(result).toMatchObject({bodyTruncated:true,errorMessage:"Assertion failed: response too large to evaluate"});
  expect(responses[0].destroyed).toBe(true);
  simulate([{chunks:[Buffer.alloc(cap,32),Buffer.from(secret)]}]);
  expect(await checkEndpoint(target,{assertions:[{type:"bodyNotContains",value:secret}]}))
    .toMatchObject({bodyTruncated:true,errorMessage:null});
});

const response = {statusCode:200,headers:{test:secret},bytes:Buffer.from('{"data":{"items":[{"n":3}]}}')};
const matches = rule => failureReason([rule],response,140,AbortSignal.timeout(5000));
test.each([
  [{type:"statusCode",codes:[200,204]}, {codes:[201]}],
  [{type:"statusCode",min:200,max:299}, {min:400,max:499}],
  [{type:"bodyContains",value:"items"}, {value:secret}],
  [{type:"bodyNotContains",value:secret}, {value:"items"}],
  [{type:"bodyRegex",pattern:"it.ms"}, {pattern:"absent"}],
  [{type:"jsonPath",path:"data.items[0].n",operator:"equals",value:3}, {value:"3"}],
  [{type:"jsonPath",path:"data.items[0].n",operator:"notEquals",value:"3"}, {value:3}],
  [{type:"jsonPath",path:"data.items[0].n",operator:"gt",value:2}, {value:3}],
  [{type:"jsonPath",path:"data.items[0].n",operator:"lt",value:4}, {value:3}],
  [{type:"jsonPath",path:"data.items[0].n",operator:"exists"}, {path:"data.missing"}],
  [{type:"header",name:"TEST",operator:"equals",value:secret}, {value:"other"}],
  [{type:"header",name:"test",operator:"contains",value:"token"}, {value:"absent"}],
  [{type:"header",name:"test",operator:"exists"}, {name:"absent"}],
  [{type:"maxLatencyMs",value:140}, {value:139}],
])("checks %j and reports a safe failure", async (rule, change) => {
  expect(await matches(rule)).toBeNull();
  expect(await matches({...rule,...change})).toBe("Assertion failed: "+rule.type);
});
test("pathological regex times out off-thread and is terminated", async () => {
  const terminate = jest.spyOn(threads.Worker.prototype,"terminate");
  let tick = false;
  const timer = setTimeout(()=>{tick=true;},20);
  try {
    const reason = await failureReason([{type:"bodyRegex",pattern:"^(a+)+$"}],
      {...response,bytes:Buffer.from("a".repeat(30000)+"!")},1,AbortSignal.timeout(5000));
    expect(reason).toMatch(/regex timed out/);
    expect(terminate).toHaveBeenCalledTimes(1);
    expect(tick).toBe(true);
  } finally {clearTimeout(timer);}
});
test("regex sees only the first 100 KiB and default status applies with body assertions", async () => {
  expect(await failureReason([{type:"bodyRegex",pattern:"END"}],{...response,bytes:Buffer.from("a".repeat(102400)+"END")},0,AbortSignal.timeout(5000))).toMatch(/failed/);
  const failed = {...response,statusCode:404};
  expect(await failureReason([{type:"bodyContains",value:"items"}],failed,0,AbortSignal.timeout(5000))).toBe("HTTP status 404");
  expect(await failureReason([{type:"statusCode",codes:[404]}],failed,0,AbortSignal.timeout(5000))).toBeNull();
});
test.each(["Host","CONTENT-LENGTH","Transfer-Encoding","Connection","Upgrade","pRoXy-Key","accept-encoding","bad name"])("rejects header %s", name=>{
  expect(validateOptions({headers:[{name,value:secret}]}).error).toBeTruthy();
});
test.each([{body:"x"},{method:"PUT"},{method:"POST",body:"é".repeat(1025)},
  {headers:Array(11).fill({name:"X-Test",value:""})},{headers:[{name:"x",value:"x".repeat(501)}]},
  {headers:[{name:"x",value:"abc\r\nInjected: yes"}]}, {assertions:Array(6).fill({type:"maxLatencyMs",value:100})},
  {assertions:[{type:"bodyRegex",pattern:"["}]},{assertions:[{type:"bodyRegex",pattern:"a".repeat(201)}]},
  {assertions:[{type:"maxLatencyMs",value:5001}]},{assertions:[{type:"maxLatencyMs",value:99}]},
  {assertions:[{type:"jsonPath",path:"foo.__proto__",operator:"exists"}]},
])("rejects invalid options %#", options=>expect(validateOptions(options).error).toBeTruthy());
test.each(["bodyContains","bodyNotContains","bodyRegex","jsonPath"])("HEAD rejects %s on partial edit", type=>{
  expect(validateOptions({method:"HEAD"},{assertions:[{type,value:"x",pattern:"x",path:"x",operator:"exists"}]}).error).toMatch(/HEAD/);
});
test("real assertion verdicts open and resolve the same incident", async () => {
  const monitor={_id:"1",url:target,intervalSeconds:60,currentStatus:"up",consecutiveFailures:0,consecutiveSuccesses:0,
    assertions:[{type:"header",name:"test",operator:"equals",value:"ok"}]};
  simulate([secret,secret,secret,"ok","ok"].map(test=>({headers:{test}})));
  jest.spyOn(Monitor,"findById").mockReturnValue({select:async()=>monitor});
  jest.spyOn(Monitor,"findByIdAndUpdate").mockImplementation(async(_,fields)=>Object.assign(monitor,fields));
  jest.spyOn(Check,"create").mockImplementation(async fields=>fields);
  jest.spyOn(Incident,"findOne").mockResolvedValue(null);
  const open=jest.spyOn(Incident,"create").mockImplementation(async fields=>fields);
  const resolve=jest.spyOn(Incident,"findOneAndUpdate").mockResolvedValue({});
  for(const state of ["up","up","down","down","up"]){
    const check=await checkMonitor("1");
    expect(check.statusCode).toBe(200);
    expect(monitor.currentStatus).toBe(state);
    expect(JSON.stringify(check)).not.toContain(secret);
  }
  expect(open).toHaveBeenCalledTimes(1);
  expect(resolve).toHaveBeenCalledTimes(1);
});
