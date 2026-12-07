import "./AuthScreen.css";

export default function AuthScreen({ registering = false, children, onSwitch, busy }) {
  return (
    <main className="auth-screen">
      <aside className="auth-brand" aria-label="PulseWatch uptime monitoring">
        <strong className="auth-wordmark"><span aria-hidden="true">∿</span> PulseWatch</strong>
        <div className="auth-art" aria-hidden="true">
          <div className="auth-art-title">Uptime<br />monitoring.</div>
          <svg viewBox="0 0 600 150" preserveAspectRatio="none">
            <path d="M0 96 H65 L75 91 L83 96 H134 L146 104 L163 29 L179 122 L194 83 L206 96 H315 L325 90 L338 96 H391 L402 104 L420 29 L436 122 L452 83 L466 96 H600" />
          </svg>
        </div>
      </aside>
      <section className="auth-content">
        <div className="auth-panel">
          <h1>{registering ? "Create an account" : "Log in"}</h1>
          <p className="auth-intro">{registering ? "Start monitoring your websites and services." : "Access your monitors and incident history."}</p>
          {children}
          <p className="auth-switch">{registering ? "Already have an account?" : "New to PulseWatch?"}{" "}
            <button type="button" disabled={busy} onClick={onSwitch}>{registering ? "Log in" : "Create an account"}</button>
          </p>
        </div>
      </section>
    </main>
  );
}
