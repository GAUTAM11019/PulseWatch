import { AuthLayout, PasswordField } from "./Login";

import { useState } from "react";

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

function Register({ onRegister, onLoginClick }) {
  const [form, setForm] = useState({
    name: "",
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

      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Registration failed");
      }

      alert("Account created successfully. Please log in.");
      onRegister();
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout registering onSwitch={onLoginClick} busy={loading}>
      <form onSubmit={handleSubmit}>
        <div className="pw-field">
          <label htmlFor="pw-name">Username</label>
          <input id="pw-name" name="name" type="text" autoComplete="username" value={form.name} onChange={handleChange} required />
        </div>
        <div className="pw-field">
          <label htmlFor="pw-email">Email</label>
          <input id="pw-email" name="email" type="email" autoComplete="email" value={form.email} onChange={handleChange} required />
        </div>
        <PasswordField registering value={form.password} onChange={handleChange} />
        {error && <p className="pw-error" role="alert" aria-live="assertive">{error}</p>}
        <button className="pw-submit" type="submit" disabled={loading}>
          {loading && <span className="pw-spinner" aria-hidden="true" />}
          {loading ? "Creating..." : "Create account"} 
        </button>
      </form>
    </AuthLayout>
  );
}

export default Register;

