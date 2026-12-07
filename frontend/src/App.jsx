import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";
import Landing from "./Landing";
import { useEffect, useState, lazy, Suspense } from "react";
import "./App.css";
import { DiscordMark } from "./Discord";
import Login from "./Login";
import Register from "./Register";

const Dashboard = lazy(() => import("./components/monitors/Dashboard"));
const Detail = lazy(() => import("./components/monitors/Detail"));
import MonitorForm from "./components/monitors/MonitorForm";
import { Modal, Topbar } from "./components/ui/Workspace";
import { toast, Toaster } from "sonner";
import { API_URL, authHeaders, statusRequest } from "./statusApi";
import PublicStatus, { Skeleton } from "./PublicStatus";
import StatusSettings from "./StatusSettings";

import { AdvancedEditor } from "./AdvancedMonitor";

function WebhookField({ value, onChange, configured }) {
  const valid =
    /^https:\/\/(?:discordapp\.com|(?:ptb\.|canary\.)?discord\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(
      value.trim().replace(/^https:\/\/[^/]+/i, (host) => host.toLowerCase()),
    );
  return (
    <label className="discord-setting">
      <span>
        <DiscordMark /> Discord Webhook URL (optional)
      </span>
      {!configured && (
        <small>
          Send incident and recovery alerts to this Discord channel.
        </small>
      )}
      <input
        type="password"
        autoComplete="off"
        placeholder="https://discord.com/api/webhooks/..."
        name="webhookUrl"
        value={value}
        onChange={onChange}
      />
      {configured && (
        <small>
          Webhook configured. Leave blank to keep it, or enter a new one
        </small>
      )}
      {value.trim() && !valid && (
        <small role="status">Enter a valid HTTPS Discord webhook URL.</small>
      )}
    </label>
  );
}

function WebhookEditor({ monitor, onSaved, initiallyOpen = false }) {
  const [editing, setEditing] = useState(initiallyOpen);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function close() {
    setEditing(false);
    setValue("");
    setError("");
  }

  async function save(webhookUrl) {
    setSaving(true);
    try {
      const response = await fetch(API_URL + "/api/monitors/" + monitor._id, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ webhookUrl }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Failed to update monitor");
      onSaved(data);
      close();
    } catch (error) {
      toast.error(error.message);
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  if (!editing)
    return <button onClick={() => setEditing(true)}>Edit alerts</button>;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save(value.trim() || undefined);
      }}
    >
      <WebhookField
        value={value}
        onChange={(event) => setValue(event.target.value)}
        configured={monitor.webhookConfigured}
      />
      {error && <p role="alert">{error}</p>}
      <button disabled={saving}>Save</button>
      {monitor.webhookConfigured && (
        <button type="button" disabled={saving} onClick={() => save(null)}>
          Remove webhook
        </button>
      )}
      <button type="button" disabled={saving} onClick={close}>
        Cancel
      </button>
    </form>
  );
}

function AppRoutes() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    Boolean(localStorage.getItem("token")),
  );
  const navigate = useNavigate();

  const [monitors, setMonitors] = useState([]);
  const [history, setHistory] = useState({});
  const [incidents, setIncidents] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [adding, setAdding] = useState(false),
    [removing, setRemoving] = useState(null);
  const [checkingId, setCheckingId] = useState(null),
    [updatingId, setUpdatingId] = useState(null);
  const [revision, setRevision] = useState(0);
  const [metricErrors, setMetricErrors] = useState({});
  const ids = monitors.map((m) => m._id).join(",");
  useEffect(() => {
    if (!ids || !isAuthenticated) return;
    const controller = new AbortController();
    const queue = ids.split(",");
    setMetricErrors({});
    async function load() {
      while (queue.length && !controller.signal.aborted) {
        const id = queue.shift();
        await Promise.all(
          [
            ["checks", setHistory],
            ["incidents", setIncidents],
          ].map(async ([path, save]) => {
            try {
              const data = await statusRequest("monitors/" + id + "/" + path, {
                signal: controller.signal,
              });
              if (!controller.signal.aborted)
                save((old) => ({ ...old, [id]: data }));
            } catch (e) {
              if (!controller.signal.aborted)
                setMetricErrors((old) => ({ ...old, [id]: e.message }));
            }
          }),
        );
      }
    }
    void Promise.all(Array.from({ length: 3 }, load));
    return () => controller.abort();
  }, [ids, isAuthenticated, revision]);

  async function fetchMonitors() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(`${API_URL}/api/monitors`, {
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to fetch monitors");
      }

      setMonitors(data);
    } catch (error) {
      toast.error(error.message);
      setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isAuthenticated) {
      fetchMonitors();
    }
  }, [isAuthenticated]);

  async function handleCheck(monitorId) {
    try {
      setCheckingId(monitorId);
      setError("");

      const response = await fetch(
        `${API_URL}/api/monitors/${monitorId}/check`,
        {
          method: "POST",
          headers: authHeaders(),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Check failed");
      }

      await fetchMonitors();

      setRevision((n) => n + 1);
      toast.success(
        `Status: ${data.status}\nResponse time: ${data.responseTimeMs} ms`,
      );
    } catch (error) {
      toast.error(error.message);
      setError(error.message);
    } finally {
      setCheckingId(null);
    }
  }

  async function handleDelete(monitorId) {
    try {
      setRemoving(null);
      const response = await fetch(`${API_URL}/api/monitors/${monitorId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to delete monitor");
      }

      toast.success("Monitor deleted");
      setMonitors((previous) =>
        previous.filter((monitor) => monitor._id !== monitorId),
      );
    } catch (error) {
      toast.error(error.message);
      setError(error.message);
    }
  }

  async function handleTogglePause(monitor) {
    try {
      setUpdatingId(monitor._id);

      const response = await fetch(`${API_URL}/api/monitors/${monitor._id}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          isPaused: !monitor.isPaused,
        }),
      });

      const updatedMonitor = await response.json();

      if (!response.ok) {
        throw new Error(updatedMonitor.message || "Failed to update monitor");
      }

      toast.success(
        updatedMonitor.isPaused ? "Monitor paused" : "Monitor resumed",
      );
      setMonitors((previous) =>
        previous.map((item) =>
          item._id === updatedMonitor._id ? updatedMonitor : item,
        ),
      );
    } catch (error) {
      toast.error(error.message);
      setError(error.message);
    } finally {
      setUpdatingId(null);
    }
  }

  function handleLogout() {
    localStorage.removeItem("token");
    setIsAuthenticated(false);
    setAdding(false);
    setRemoving(null);
    setError("");
    setMonitors([]);
    setSelected(null);
    setHistory({});
    setIncidents({});
  }

  const destination = <Navigate to="/dashboard" replace />;
  const login = () => navigate("/login", { replace: true });
  return (
    <Routes>
      <Route path="/" element={isAuthenticated ? destination : <Landing />} />
      <Route
        path="/login"
        element={
          isAuthenticated ? (
            destination
          ) : (
            <Login
              onLogin={() => {
                setIsAuthenticated(true);
                navigate("/dashboard", { replace: true });
              }}
              onRegisterClick={() => navigate("/register")}
            />
          )
        }
      />
      <Route
        path="/register"
        element={
          isAuthenticated ? (
            destination
          ) : (
            <Register onRegister={login} onLoginClick={login} />
          )
        }
      />
      <Route
        path="/status-page"
        element={
          isAuthenticated ? (
            <div className="workspace">
              <Topbar logout={handleLogout} />
              <StatusSettings
                history={history}
                onMonitorsChanged={(updated) =>
                  setMonitors((list) =>
                    list.map((m) => (m._id === updated._id ? updated : m)),
                  )
                }
              />
            </div>
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/dashboard"
        element={
          isAuthenticated ? renderDashboard() : <Navigate to="/login" replace />
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );

  function renderDashboard() {
    const monitor = monitors.find((m) => m._id === selected?.id);
    function saved(updated) {
      setMonitors((list) =>
        list.map((m) => (m._id === updated._id ? updated : m)),
      );
    }
    return (
      <div className="workspace">
        <Topbar logout={handleLogout} />
        <Suspense fallback={<Skeleton />}>
          <Dashboard
            monitors={monitors}
            history={history}
            incidents={incidents}
            loading={loading}
            error={error}
            retry={fetchMonitors}
            add={() => setAdding(true)}
            open={(m, tab) => setSelected({ id: m._id, tab })}
            check={handleCheck}
            pause={handleTogglePause}
            remove={setRemoving}
            checking={checkingId}
            updating={updatingId}
          />
        </Suspense>
        {adding && (
          <Modal title="Add monitor" onClose={() => setAdding(false)}>
            <MonitorForm
              onSaved={(m) => {
                setMonitors((list) => [m, ...list]);
                setAdding(false);
              }}
            />
          </Modal>
        )}
        {removing && (
          <Modal title="Delete monitor?" onClose={() => setRemoving(null)}>
            <p>
              Remove {monitors.find((m) => m._id === removing)?.name} from your
              workspace?
            </p>
            <button onClick={() => setRemoving(null)}>Cancel</button>{" "}
            <button
              className="destructive"
              onClick={() => handleDelete(removing)}
            >
              Delete monitor
            </button>
          </Modal>
        )}
        {monitor && (
          <Suspense fallback={<Skeleton />}>
            <Detail
              monitor={monitor}
              checks={history[monitor._id]}
              incidents={incidents[monitor._id]}
              initialTab={selected.tab === "Alerts" ? "Settings" : selected.tab}
              onClose={() => setSelected(null)}
              error={metricErrors[monitor._id]}
              retry={() => setRevision((n) => n + 1)}
              settings={
                <>
                  {selected.tab === "Alerts" && (
                    <WebhookEditor
                      initiallyOpen
                      monitor={monitor}
                      onSaved={saved}
                    />
                  )}
                  <MonitorForm monitor={monitor} onSaved={saved} />
                  <AdvancedEditor monitor={monitor} onSaved={saved} />
                  {selected.tab !== "Alerts" && (
                    <WebhookEditor monitor={monitor} onSaved={saved} />
                  )}
                </>
              }
            />
          </Suspense>
        )}
      </div>
    );
  }
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster richColors />
      <Routes>
        <Route path="/status/:slug" element={<PublicStatus />} />
        <Route path="/*" element={<AppRoutes />} />
      </Routes>
    </BrowserRouter>
  );
}
