import { useState } from "react";
import { statusRequest } from "./statusApi";

const types = { statusCode:"HTTP status", bodyContains:"Body contains", bodyNotContains:"Body excludes",
  bodyRegex:"Body matches regex", jsonPath:"JSON path", header:"Response header", maxLatencyMs:"Maximum latency" };
const token = /^[!#$%&'*+.^_\x60|~0-9A-Za-z-]+$/;
const forbidden = /^(host|content-length|transfer-encoding|connection|upgrade|accept-encoding|proxy-.*)$/i;

function draftRule(rule) {
  const r = { ...rule };
  if (r.type === "statusCode") r.input = r.codes?.join(", ") ?? (r.min !== undefined ? r.min+"-"+r.max : "200-299");
  if (r.type === "jsonPath") { r.input = JSON.stringify(r.value) ?? '""'; r.operator ??= "equals"; }
  if (r.type === "header") r.operator ??= "exists";
  if (r.type === "maxLatencyMs") r.value ??= 1000;
  return r;
}
export function advancedDraft(m = {}) {
  return { method:m.method || "GET", body:m.body || "", contentType:m.contentType || "",
    headers:undefined, assertions:(m.assertions || []).map(draftRule) };
}
function serializeRule(r) {
  const {type} = r;
  if (type === "statusCode") {
    const range = /^(\d{3})\s*-\s*(\d{3})$/.exec(r.input.trim());
    const valid = n => Number.isInteger(n) && n >= 100 && n <= 599;
    if (range && valid(+range[1]) && valid(+range[2]) && +range[1]<=+range[2]) return {type,min:+range[1],max:+range[2]};
    const codes = r.input.split(",").map(s=>Number(s.trim()));
    if (!codes.every(valid)) throw Error("Enter HTTP codes separated by commas, or a range such as 200-299.");
    return {type,codes};
  }
  if (type === "maxLatencyMs") {
    const value = Number(r.value);
    if (!Number.isInteger(value) || value<100 || value>5000) throw Error("Latency must be 100–5000 ms.");
    return {type,value};
  }
  if (type === "bodyRegex") {
    if (!r.pattern || r.pattern.length>200) throw Error("Enter a regex of 1–200 characters.");
    try { new RegExp(r.pattern); } catch { throw Error("Invalid regular expression."); }
    return {type,pattern:r.pattern};
  }
  if (type === "jsonPath") {
    if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[\d+\])*$/.test(r.path || "")) throw Error("Enter a path such as data.items[0].status.");
    const rule = {type,path:r.path,operator:r.operator};
    if (r.operator !== "exists") {
      try { rule.value = JSON.parse(r.input); } catch { throw Error('Enter a JSON value such as "ok", 5, or true.'); }
      if (["gt","lt"].includes(r.operator) && !Number.isFinite(rule.value)) throw Error("Use a number for this comparison.");
    }
    return rule;
  }
  if (type === "header") {
    if (!token.test(r.name || "")) throw Error("Enter a valid response header name.");
    return {type,name:r.name,operator:r.operator,...(r.operator !== "exists" && {value:r.value || ""})};
  }
  if (!r.value) throw Error("Enter the text to look for.");
  return {type,value:r.value};
}
export function advancedPayload(draft) {
  const {method,body,contentType,headers} = draft;
  if (new TextEncoder().encode(body).length>2048) throw Error("Request body exceeds 2 KiB.");
  const names = new Set();
  for (const h of headers || []) {
    if (!token.test(h.name) || forbidden.test(h.name)) throw Error("Invalid or forbidden request header name.");
    if (names.has(h.name.toLowerCase())) throw Error("Header names must be unique.");
    names.add(h.name.toLowerCase());
    if (h.value.length>500 || /[^\t\x20-\x7e\x80-\xff]/.test(h.value)) throw Error("Invalid request header value.");
  }
  const assertions = draft.assertions.map(r => {
    if (method==="HEAD" && (r.type.startsWith("body") || r.type==="jsonPath")) throw Error("Remove body assertions before using HEAD.");
    return serializeRule(r);
  });
  return {method,body,contentType,headers,assertions};
}

function RuleFields({rule:r, change}) {
  const input = (label,key,props={}) => <label>{label}<input {...props} value={r[key] ?? ""} onChange={e=>change({[key]:e.target.value})}/></label>;
  if (r.type==="statusCode") return input("Codes or range","input",{placeholder:"200, 204 or 200-299"});
  if (r.type==="maxLatencyMs") return input("Milliseconds","value",{type:"number",min:100,max:5000});
  if (r.type==="bodyRegex") return input("Pattern","pattern",{maxLength:200});
  if (r.type.startsWith("body")) return input("Substring","value");
  const json = r.type==="jsonPath";
  return <>{json ? input("Path","path",{placeholder:"data.items[0].status"}) : input("Header name","name")}
    <label>Comparison<select value={r.operator} onChange={e=>change({operator:e.target.value})}>
      {(json?["equals","notEquals","exists","gt","lt"]:["equals","contains","exists"]).map(op=><option key={op}>{op}</option>)}
    </select></label>
    {r.operator!=="exists" && input(json?"Expected value (JSON)":"Expected value",json?"input":"value")}
  </>;
}

export function AdvancedFields({draft, setDraft, savedNames=[]}) {
  const set = fields => setDraft({...draft,...fields});
  const {headers,assertions} = draft;
  let error;
  try { advancedPayload(draft); } catch(e) { error=e.message; }
  return <div className="advanced-fields">
    <label>HTTP method<select value={draft.method} onChange={e=>set({method:e.target.value,...(e.target.value!=="POST" && {body:"",contentType:""})})}>
      {["GET","HEAD","POST"].map(m=><option key={m}>{m}</option>)}</select></label>
    {draft.method==="POST" && <><label>Request body (2 KiB)<textarea value={draft.body} onChange={e=>set({body:e.target.value})}/></label>
      <label>Content type (optional)<input value={draft.contentType} maxLength={500} placeholder="application/json" onChange={e=>set({contentType:e.target.value})}/></label></>}
    <fieldset><legend>Request headers</legend><small>Use read-only, low-privilege tokens.</small>
      {savedNames.length>0 && headers===undefined && <p>{savedNames.map(name=><span key={name}>{name} •••• </span>)}</p>}
      {(headers || []).map((h,i)=><div className="advanced-row" key={i}>
        {["name","value"].map(k=><label key={k}>Header {k}<input type={k==="value"?"password":"text"} autoComplete="off"
          maxLength={k==="value"?500:undefined} value={h[k]} onChange={e=>set({headers:headers.map((item,n)=>i===n?{...item,[k]:e.target.value}:item)})}/></label>)}
        <button type="button" onClick={()=>set({headers:headers.filter((_,n)=>n!==i)})}>Remove header</button>
      </div>)}
      <button type="button" disabled={headers?.length>=10} onClick={()=>set({headers:[...(headers || []),{name:"",value:""}]})}>
        {savedNames.length && headers===undefined ? "Replace saved headers" : "Add header"}</button>
      {!!savedNames.length && (headers===undefined ? <button type="button" onClick={()=>set({headers:[]})}>Clear saved headers</button> :
        <button type="button" onClick={()=>set({headers:undefined})}>Keep saved headers</button>)}
    </fieldset>
    <fieldset><legend>Response assertions</legend>
      {assertions.map((r,i)=>{
        const replace = rule=>set({assertions:assertions.map((a,n)=>n===i?rule:a)});
        return <fieldset key={i}><legend>Assertion {i+1}</legend>
          <label>Type<select value={r.type} onChange={e=>replace(draftRule({type:e.target.value}))}>
            {Object.entries(types).map(([type,label])=><option value={type} key={type}>{label}</option>)}</select></label>
          <RuleFields rule={r} change={fields=>replace({...r,...fields})}/>
          <button type="button" onClick={()=>set({assertions:assertions.filter((_,n)=>n!==i)})}>Remove assertion</button>
        </fieldset>;
      })}
      <button type="button" disabled={assertions.length>=5} onClick={()=>set({assertions:[...assertions,draftRule({type:"statusCode"})]})}>Add assertion</button>
    </fieldset>
    {error && <p role="status">{error}</p>}
  </div>;
}

function EditorForm({monitor,onSaved,close}) {
  const [draft,setDraft]=useState(()=>advancedDraft(monitor));
  const [error,setError]=useState(""), [busy,setBusy]=useState(false);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const updated = await statusRequest("monitors/"+monitor._id,{method:"PATCH",body:advancedPayload(draft)});
      onSaved(updated); close();
    } catch(err){setError(err.message);} finally {setBusy(false);}
  }
  return <form onSubmit={save}><fieldset disabled={busy}><AdvancedFields draft={draft} setDraft={setDraft} savedNames={monitor.headerNames}/>
    {error && <p role="alert">{error}</p>}<button>Save advanced settings</button> <button type="button" onClick={close}>Cancel</button>
  </fieldset></form>;
}
export function AdvancedEditor({monitor,onSaved}) {
  const [open,setOpen]=useState(false);
  return <details className="monitor-advanced" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Advanced</summary>{open && <EditorForm monitor={monitor} onSaved={onSaved} close={()=>setOpen(false)}/>}
  </details>;
}
