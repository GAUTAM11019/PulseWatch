import { Brand, MonitorPreview, ThemeSwitch } from "./Landing";
import "./auth.css";
import { DiscordMark } from "./Discord";
import { useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

export function AuthLayout({ registering, children, busy, onSwitch }) {
  return (
    <main className="pw-auth">
      <aside className="pw-visual" aria-label="PulseWatch monitoring preview">
        <Brand />
        <div className="pw-story"><h2>Know before your users do.</h2><MonitorPreview /></div>
      </aside>
      <section className="pw-side" aria-labelledby="pw-title">
        <div className="pw-card">
          <div className="pw-appearance"><div className="pw-mobile-brand"><Brand /></div><ThemeSwitch /></div>
          <h1 id="pw-title">{registering ? "Create an account" : "Log in"}</h1>
          <p className="pw-sub">{registering ? "Start monitoring your websites and services." : "Access your monitors and incident history."}</p>
          {children}
          <p className="pw-footer">{registering ? "Already have an account?" : "New to PulseWatch?"}{" "}
            <button type="button" onClick={onSwitch} disabled={busy}>{registering ? "Log in" : "Create an account"}</button>
          </p>
          {!registering && <aside className="discord-login-note" aria-label="Discord integration">
            <DiscordMark />
            <div><strong>Send incident updates to Discord</strong>
              <p>Connect a monitor to your team’s channel to see when it goes down and how long recovery took.</p>
            </div>
          </aside>}
        </div>
      </section>
    </main>
  );
}

export function PasswordField({ value, onChange, registering = false }) {
  const [visible, setVisible] = useState(false);
  const variety = [/[a-z]/i, /[0-9]/, /[^a-z0-9\s]/i].filter(pattern => pattern.test(value)).length;
  const strength = !value ? "" : value.length < 8 || variety < 2 ? "Weak" : variety === 3 ? "Strong" : "Medium";
  return (
    <div className="pw-field">
      <label htmlFor="pw-password">Password</label>
      <div className="pw-password">
        <input id="pw-password" type={visible ? "text" : "password"} name="password"
          autoComplete={registering ? "new-password" : "current-password"} value={value}
          onChange={onChange} required minLength={registering ? 8 : undefined}
          aria-describedby={registering ? "pw-hint pw-strength" : undefined} />
        <button type="button" className="pw-eye" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{visible && <path d="m3 3 18 18" />}</svg>
        </button>
      </div>
      {registering && <>
        <small id="pw-hint">Use 8 or more characters with a mix of letters, numbers &amp; symbols</small>
        <div className="pw-strength" data-level={strength}><span aria-hidden="true" /><small id="pw-strength" aria-live="polite">{strength && `Strength: ${strength}`}</small></div>
      </>}
    </div>
  );
}

function Login({ onLogin, onRegisterClick }) {
  const [form, setForm] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((previousForm) => ({
      ...previousForm,
      [name]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    try {
      setLoading(true);
      setError("");

      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Login failed");
      }

      localStorage.setItem("token", data.token);
      onLogin();
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout onSwitch={onRegisterClick} busy={loading}>
      <form onSubmit={handleSubmit}>
        <div className="pw-field">
          <label htmlFor="pw-email">Email</label>
          <input id="pw-email" name="email" type="email" autoComplete="email" value={form.email} onChange={handleChange} required />
        </div>
        <PasswordField value={form.password} onChange={handleChange} />
        {error && <p className="pw-error" role="alert" aria-live="assertive">{error}</p>}
        <button className="pw-submit" type="submit" disabled={loading}>
          {loading && <span className="pw-spinner" aria-hidden="true" />}
          {loading ? "Logging in..." : "Log in"} 
        </button>
      </form>
    </AuthLayout>
  );
}

export default Login;


