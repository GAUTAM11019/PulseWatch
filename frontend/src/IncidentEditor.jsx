import { useEffect, useState } from "react";
import { Timeline, Skeleton } from "./PublicStatus";
import { statusRequest } from "./statusApi";

function Commentary({ monitorId, incident, summary, onSummary }) {
  const path = "monitors/" + monitorId + "/incidents/" + incident._id;
  const resolved = Boolean(incident.resolvedAt);
  const [status,setStatus] = useState("investigating"), [message,setMessage] = useState("");
  const [draft,setDraft] = useState(summary), [updates,setUpdates] = useState(null);
  const [error,setError] = useState(""), [notice,setNotice] = useState(""), [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    statusRequest(path + "/updates", { signal:controller.signal }).then(list=>{
      if (!controller.signal.aborted) setUpdates(list);
    }).catch(e=>{ if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path, attempt]);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await statusRequest(path + "/updates", { method:"POST", body:{ status:resolved ? "resolved" : status, message } });
      setMessage(""); setNotice("Update posted."); setAttempt(n=>n+1);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function saveSummary(value) {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await statusRequest(path + "/postmortem", { method:"PATCH", body:{summary:value} });
      setDraft(data.summary); onSummary(data.summary); setNotice(data.summary ? "Post-mortem saved." : "Post-mortem cleared.");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <div className="sp-editor">
    {updates ? <Timeline updates={updates}/> : !error && <Skeleton/>}
    {error && <p role="alert">{error} <button onClick={()=>setAttempt(n=>n+1)}>Reload timeline</button></p>}
    <form onSubmit={submit}><label>Update status<select disabled={busy || resolved} value={resolved ? "resolved" : status}
      onChange={e=>setStatus(e.target.value)}>{(resolved ? ["resolved"] : ["investigating","identified","monitoring"]).map(s=><option key={s}>{s}</option>)}</select></label>
      <label>Public incident message<textarea required maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/><small>{message.length}/1000</small></label>
      <button disabled={busy || !message.trim()}>Post update</button></form>
    {resolved ? <form onSubmit={e=>{e.preventDefault();saveSummary(draft);}}><label>Post-mortem<textarea value={draft} maxLength={2000} onChange={e=>setDraft(e.target.value)}/><small>{draft.length}/2000</small></label>
      <button disabled={busy}>Save post-mortem</button> <button type="button" disabled={busy || !summary} onClick={()=>saveSummary("")}>Clear</button></form>
    : <p>Post-mortem is available once the incident resolves.</p>}
    <p role="status">{notice}</p></div>;
}
export default function IncidentEditor({monitorId, incident}) {
  const [open,setOpen] = useState(false), [summary,setSummary] = useState(incident.postMortem?.summary || "");
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>Updates and post-mortem</summary>
    {open && <Commentary monitorId={monitorId} incident={incident} summary={summary} onSummary={setSummary}/>}</details>;
}
