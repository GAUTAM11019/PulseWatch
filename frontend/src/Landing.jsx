import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import StatusHistoryDemo from './components/monitors/StatusHistoryDemo';
import { Link } from 'react-router-dom';
import './landing.css';
import { DiscordMark } from './Discord';

const features = [
  ['Scheduled checks','Check availability at regular intervals.','M12 3a9 9 0 1 0 .1 0M12 7v5l4 2'],
  ['Incident detection','Group consecutive failures into one incident.','M2 12h5l3-8 4 16 3-8h5'],
  ['Discord alerts','Choose a channel for each monitor. Get a message when an incident opens and another when it resolves.',<DiscordMark />],
  ['Response-time charts','See when an endpoint starts slowing down.','M3 3v17h18M6 15l5-6 4 3 5-7'],
  ['SSRF-safe validation','Validate monitor targets before sending checks.','M12 2l8 4v6q0 6-8 10-8-4-8-10V6z'],
  ['Pause/resume','Pause checks during planned maintenance.','M7 4h3v16H7zM15 4h3v16h-3z'],
  ['Public status pages','Publish selected services under their public names. Visitors can see daily uptime and active incidents without signing in.','M3 4h18v16H3zM3 9h18'],
  ['Incident updates','Post investigation updates during an outage and a post-mortem after recovery.','M4 3h16v18H4zM7 8h10M7 12h10M7 16h6'],
  ['Secure JWT auth','Access your monitors with token-based authentication.','M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3']
];
const questions = [
  ['How does incident detection work?','Three consecutive failures open an incident. Two successful checks resolve it.'],
  ['What is the check interval?','The check interval is the time between scheduled requests to an endpoint.'],
  ['Is my data secure?','Your dashboard requires a valid authentication token.'],
  ['Can I pause a monitor?','Yes. Pause the monitor from your dashboard during maintenance, then resume it when the endpoint is ready.'],
  ['Do you support private endpoints?','Use a publicly reachable endpoint. Private network targets are restricted.']
];
const timeline = ['Failure 1','Failure 2','Failure 3 · Down','Incident open','Success 1','Success 2 · Up','Resolved'];
function useMotion() {
  const [motion,set] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => set(!query.matches);
    query.addEventListener('change',change);
    return () => query.removeEventListener('change',change);
  },[]);
  return motion;
}

const themeKey = 'pulsewatch.appearance';

function preferredTheme() {
  try {
    const saved = localStorage.getItem(themeKey);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* Private browsing can restrict storage. */ }
  if (location.pathname.startsWith('/status/')) return 'dark';
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function ThemeSwitch() {
  const [theme, setTheme] = useState(preferredTheme);
  useLayoutEffect(() => {
    document.documentElement.dataset.pulseTheme = theme;
  }, [theme]);
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: light)');
    const sync = () => setTheme(preferredTheme());
    query.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    return () => {
      query.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(themeKey, next); } catch { /* Still switch this view. */ }
    setTheme(next);
  }
  return <button type="button" className="theme-switch" onClick={toggle}
    aria-label="Dark mode" aria-pressed={theme === 'dark'}
    title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
    <svg aria-hidden="true" viewBox="0 0 24 24">
      {theme === 'dark'
        ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
        : <path d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z"/>}
    </svg>
  </button>;
}
export function Brand() {
  return <Link className="brand" to="/"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M1 17h7l4-12 6 22 4-14 3 4h6"/></svg>PulseWatch</Link>;
}

export function MonitorPreview({stage=0}) {
  const down=stage>=2 && stage<5;
  const motion = useMotion();
  const [times,setTimes] = useState([142,86,203,118]);
  const frame = useRef(null);
  useEffect(() => {
    if (!motion) return;
    const timer = setInterval(() => setTimes([142,86,203,118].map(n => n + Math.round(Math.random()*16)-8)),2000);
    return () => clearInterval(timer);
  },[motion]);
  function tilt(e) {
    if (!motion || e.pointerType !== 'mouse') return;
    const box = frame.current.getBoundingClientRect();
    frame.current.animate([{transform:`perspective(900px) rotateY(${12*((e.clientX-box.left)/box.width-.5)}deg) rotateX(${-12*((e.clientY-box.top)/box.height-.5)}deg)`}],{duration:120,fill:'forwards'}).finished.catch(()=>{});
  }
  return <div className="preview glass" ref={frame} onPointerMove={tilt} onPointerLeave={()=>frame.current.getAnimations().forEach(a=>a.cancel())}>
    <header><strong>Monitor overview</strong><small><i className="dot"/> Simulated checks</small></header>
    <div className="plot"><small>{down ? "Latest API check" : "Response time"}</small><strong>{down ? "503" : times[0]} <small>{down ? "HTTP" : "ms"}</small></strong>
    <svg viewBox="0 0 400 70" role="img" aria-label="Illustrative response-time trend">
      <path className="axis" d="M0 15h400M0 35h400M0 55h400"/>
      <defs><clipPath id="pw-trace"><rect className="chart-mask" width="400" height="70"/></clipPath></defs><g clipPath="url(#pw-trace)" className="trace"><path d="m0 48 20-2 12 4 15-9 18 3 12-22 11 20 18-4 14 5 19-14 14 9 18-3 12 6 16-5 12-25 13 20 15 3 19-7 12 9 20-6 18 5 17-10 18 6 19-2 19 4 16-6 15 1"/><circle cx="392" cy="28" r="3"/></g></svg></div>
    {['api.example.com','auth.example.com','cdn.example.com','status.example.com'].map((host,i)=><div className="monitor" key={host}><i className="dot" data-down={down && i===0}/><code>{host}</code><span>{i===0 && down ? "Down" : times[i]+" ms"}</span></div>)}
    <small className="demo-alert"><DiscordMark/>{down ? "Outage alert sent to #on-call" : stage>=5 ? "Recovery alert sent to #on-call" : "Discord alerts enabled · #on-call"}</small>
  </div>;
}

export default function Landing(){
  const motion=useMotion(), root=useRef(null), bar=useRef(null);
  const [menu,setMenu]=useState(false),[scrolled,setScrolled]=useState(false),[faq,setFaq]=useState(-1),[stage,setStage]=useState(0);
  const [paused,setPaused]=useState(false);
  useEffect(()=>{
    const update=()=>{setScrolled(scrollY>20);bar.current?.setAttribute('width',Math.min(100,100*scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight))+'%');};
    update();window.addEventListener('scroll',update,{passive:true});
    const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('shown');observer.unobserve(e.target);}}));
    root.current.querySelectorAll('.reveal').forEach(el=>observer.observe(el));
    return ()=>{observer.disconnect();window.removeEventListener('scroll',update);};
  },[]);
  useEffect(()=>{if(!motion || paused)return;const id=setInterval(()=>setStage(s=>(s+1)%timeline.length),2400);return ()=>clearInterval(id);},[motion,paused]);
  function trackPointer(e) {
    if (!motion || e.pointerType !== 'mouse') return;
    const target=e.target.closest('.primary,.tile');
    if (!target) return;
    const box=target.getBoundingClientRect();
    const x=e.clientX-box.left, y=e.clientY-box.top;
    const light=target.querySelector('.spot');
    const element=light || target;
    const transform=light ? `translate(${x-80}px,${y-80}px)` : `translate(${(x/box.width-.5)*6}px,${(y/box.height-.5)*6}px)`;
    element.getAnimations().filter(a=>a.id==='pointer').forEach(a=>a.cancel());
    element.animate([{transform}],{id:'pointer',duration:100,fill:'forwards'});
  }
  const links=<><a href="#features">Features</a><a href="#how">How it works</a><a href="#faq">FAQ</a></>;
  const start=(label)=><Link className="btn primary" to="/register">{label}</Link>;
  return <div ref={root} className="landing" onPointerMove={trackPointer} onPointerOut={e=>{const t=e.target.closest(".primary,.tile");if(t && !t.contains(e.relatedTarget)) t.getAnimations({subtree:true}).filter(a=>a.id==="pointer").forEach(a=>a.cancel());}} onKeyDown={e=>{if(e.key==='Escape')setMenu(false);}}>
    <svg className="progress" aria-hidden="true"><rect ref={bar} height="2"/></svg>
    <header className={'nav '+(scrolled?'compact':'')}><div className="wrap"><Brand/><nav aria-label="Sections">{links}</nav><div className="actions"><Link className="btn" to="/login">Log in</Link>{start('Get started')}</div><ThemeSwitch/><button className="menu" aria-expanded={menu} aria-controls="mobile-nav" onClick={()=>setMenu(!menu)}>Menu</button></div>
    {menu&&<nav id="mobile-nav" onClick={()=>setMenu(false)}>{links}<Link to="/login">Log in</Link>{start('Get started')}</nav>}</header>
    <main className="wrap"><section className="hero"><h1>{'Know before your users do.'.split(' ').map(w=><span key={w}>{w} </span>)}</h1>
    <p>Monitor API uptime, track slow responses, and get <a className="hero-discord" href="#discord-alerts"><DiscordMark /> Discord alerts</a> when a service goes down or recovers.</p><div className="buttons">{start('Start monitoring')}<a className="btn" href="#demo">View demo</a></div>
    <div className="hero-preview"><MonitorPreview stage={stage}/></div><div className="atmosphere" aria-hidden="true">{Array.from({length:20},(_,i)=><i key={i}/>)}</div><div className="sweep" aria-hidden="true"/></section>
    <dl className="landing-facts" aria-label="Monitoring capabilities">{[
      ["3 failures","Open an incident"],["2 successes","Confirm recovery"],["90 days","Public uptime history"],["30 days","Resolved incident history"]
    ].map(([value,label])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <section id="features"><h2>Monitoring essentials</h2><div className="grid">
      {features.map(([title, copy, icon]) => (
        <article key={title} id={title === 'Discord alerts' ? 'discord-alerts' : undefined} className="glass tile reveal">
          <i className="spot" aria-hidden="true" />
          {typeof icon === 'string' ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon}/></svg> : icon}
          <h3>{title}</h3><p>{copy}</p>
        </article>
      ))}
      </div>
    </section>
    <section id="how"><h2>How it works</h2><ol className="steps reveal">{['Add your endpoint','Set a check interval','Follow uptime and incidents'].map((t,i)=><li key={t}><b>{i+1}</b>{t}</li>)}</ol></section>
    <section id="demo"><h2>From failed check to public update</h2>
      <p>Follow a simulated outage for the Orders API. This monitor is published and has a Discord webhook configured.</p>
      <div className="glass timeline" aria-label="Example incident timeline">{timeline.map((step,i)=><button type="button" key={step} aria-pressed={stage===i} className={(i<=stage?'lit ':'')+(i<4?'failure':'recovery')} onClick={()=>{setPaused(true);setStage(i)}}>{step}</button>)}</div>
      {motion && <button type="button" className="btn" onClick={()=>setPaused(!paused)}>{paused?'Play demo':'Pause demo'}</button>}
      <div className="demo-panels">
        <article className="glass"><h3><DiscordMark/> #on-call</h3><strong>{stage<2?'Waiting for a third failure':stage<5?'Outage alert sent':'Recovery alert sent'}</strong><p>{stage<2?'The API check failed. The incident threshold has not been reached.':stage<5?'Orders API is down. Three consecutive HTTPS checks failed.':'Orders API is up again. The recovery message includes downtime and response time.'}</p></article>
        <StatusHistoryDemo stage={stage}/>
      </div>
    </section>
    <section id="faq"><h2>Frequently asked questions</h2>{questions.map(([q,a],i)=><div className="question" key={q}><h3><button aria-expanded={faq===i} aria-controls={'answer'+i} onClick={()=>setFaq(faq===i?-1:i)}>{q}<span>{faq===i?'−':'+'}</span></button></h3><div id={'answer'+i} className="answer" aria-hidden={faq!==i}><div><p>{a}</p></div></div></div>)}</section>
    <section className="glass final"><h2>Start monitoring your API</h2>{start('Start monitoring')}</section></main>
    <footer className="wrap"><div><Brand/><p>Made by gautampulakala</p><small>© {new Date().getFullYear()} PulseWatch</small></div><div><strong>Product</strong>{links}</div><div><strong>Account</strong><Link to="/login">Log in</Link><Link to="/register">Register</Link></div><div><strong>Resources</strong><a href="#faq">FAQ</a><a href="#demo">Incident demo</a><small>GitHub · coming soon</small></div></footer>
  </div>;
}



