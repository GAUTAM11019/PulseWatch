import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Switch } from "./components/ui/switch";
import { z } from "zod";
import { toast } from "sonner";
import { statusRequest } from "./statusApi";
import { serviceHistory } from "./components/monitors/metrics";
import { Service, Skeleton } from "./PublicStatus";

export default function StatusSettings({ onMonitorsChanged, history }) {
  const [page, setPage] = useState(null),
    [monitors, setMonitors] = useState([]),
    [saved, setSaved] = useState([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [published, setPublished] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    setError("");
    Promise.all([
      statusRequest("status-page", opts),
      statusRequest("monitors", opts),
    ])
      .then(([settings, list]) => {
        if (!controller.signal.aborted) {
          setPage(settings);
          setPublished(settings);
          setMonitors(list);
          setSaved(list);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [attempt]);
  function change(key, value) {
    setPage({ ...page, [key]: value });
    setNotice("");
  }
  function changeMonitor(id, key, value) {
    setMonitors((list) =>
      list.map((m) => (m._id === id ? { ...m, [key]: value } : m)),
    );
    setNotice("");
  }
  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    let count = 0;
    let settingsWritten = false;
    try {
      async function savePage(isEnabled) {
        const result = await statusRequest("status-page", {
          method: "PUT",
          body: { ...page, isEnabled },
        });
        setPublished(result);
        settingsWritten = true;
        return result;
      }
      // Claim a changed slug before changing visibility. Publish a new page after its selections are saved.
      const publishLast =
        page.isEnabled &&
        (!published.isEnabled ||
          published.slug !== page.slug.trim().toLowerCase());
      let result = await savePage(page.isEnabled && !publishLast);
      for (const monitor of monitors) {
        const original = saved.find((m) => m._id === monitor._id);
        if (
          Boolean(monitor.showOnStatusPage) ===
            Boolean(original.showOnStatusPage) &&
          (monitor.publicName || "") === (original.publicName || "")
        )
          continue;
        const updated = await statusRequest("monitors/" + monitor._id, {
          method: "PATCH",
          body: {
            showOnStatusPage: Boolean(monitor.showOnStatusPage),
            publicName: monitor.publicName || "",
          },
        });
        count++;
        setSaved((list) =>
          list.map((m) => (m._id === updated._id ? updated : m)),
        );
        onMonitorsChanged(updated);
      }
      if (publishLast) result = await savePage(true);
      setPage(result);
      toast.success("Status page settings saved");
      setNotice("Status page settings saved.");
    } catch (e) {
      setError(
        (settingsWritten ? "Page settings saved. " : "") +
          (count ? count + " monitor settings saved. " : "") +
          e.message,
      );
    } finally {
      setBusy(false);
    }
  }
  const { handleSubmit } = useForm();
  const [availability, setAvailability] = useState("");
  const slug = page?.slug.trim().toLowerCase();
  const url = slug
    ? window.location.origin + "/status/" + encodeURIComponent(slug)
    : "";
  const reserved = [
    "api",
    "admin",
    "login",
    "register",
    "dashboard",
    "status",
    "www",
    "app",
    "settings",
    "pulsewatch",
  ];
  const validSlug = z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .refine((s) => !reserved.includes(s));
  const slugError =
    page && (slug || page.isEnabled) && !validSlug.safeParse(slug).success;
  useEffect(() => {
    if (!slug || slugError || slug === published?.slug) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        await statusRequest("public/status/" + encodeURIComponent(slug), {
          publicPage: true,
          signal: controller.signal,
        });
        if (!controller.signal.aborted)
          setAvailability("This address is already published.");
      } catch (e) {
        if (!controller.signal.aborted)
          setAvailability(
            e.status === 404
              ? "No public page at this address. Availability is confirmed when you save."
              : "Availability will be checked when you save.",
          );
      }
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [slug, slugError, published?.slug]);
  const visible = monitors.filter((m) => m.showOnStatusPage);
  const dirty =
    JSON.stringify(page) !== JSON.stringify(published) ||
    monitors.some(
      (m, i) =>
        !!m.showOnStatusPage !== !!saved[i]?.showOnStatusPage ||
        (m.publicName || "") !== (saved[i]?.publicName || ""),
    );
  const publishedUrl =
    published?.isEnabled && published.slug
      ? window.location.origin + "/status/" + encodeURIComponent(published.slug)
      : "";
  return (
    <main className="sp-owner">
      <h1>Status page</h1>
      {error && <p role="alert">{error}</p>}
      {!page ? (
        error ? (
          <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        ) : (
          <Skeleton />
        )
      ) : (
        <div className="settings-layout">
          <form onSubmit={handleSubmit(save)}>
            <fieldset disabled={busy}>
              <label className="sp-toggle">
                <Switch
                  aria-label="Enable public status page"
                  checked={page.isEnabled}
                  onCheckedChange={(v) => change("isEnabled", v)}
                />
                Enable public status page
              </label>
              <label>
                Page slug
                <input
                  value={page.slug}
                  maxLength={30}
                  required={page.isEnabled}
                  onChange={(e) => {
                    setAvailability("");
                    change("slug", e.target.value);
                  }}
                />
              </label>
              {slugError && (
                <small role="alert">
                  Choose 3–30 lowercase letters, numbers or single hyphens.
                  Reserved names are unavailable.
                </small>
              )}
              {url && <small>{url}</small>}
              {slug !== published?.slug && !slugError && (
                <small role="status">{availability}</small>
              )}
              {publishedUrl && (
                <div className="sp-url">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(publishedUrl);
                        setNotice("Link copied.");
                      } catch {
                        setError("Copy the displayed address manually.");
                      }
                    }}
                  >
                    Copy link
                  </button>{" "}
                  <a href={publishedUrl} target="_blank" rel="noreferrer">
                    Open page
                  </a>
                </div>
              )}
              <label>
                Title
                <input
                  maxLength={80}
                  value={page.title}
                  onChange={(e) => change("title", e.target.value)}
                />
                <small>{page.title.length}/80</small>
              </label>
              <label>
                Description
                <textarea
                  maxLength={280}
                  value={page.description}
                  onChange={(e) => change("description", e.target.value)}
                />
                <small>{page.description.length}/280</small>
              </label>
              <h2>Public monitors</h2>
              {(!page.isEnabled || !visible.length) && (
                <p role="note">
                  This page returns a 404 until you enable it and select a
                  monitor.
                </p>
              )}
              <table className="pw-table picker">
                <thead>
                  <tr>
                    <th>Public</th>
                    <th>Monitor</th>
                    <th>Display name</th>
                  </tr>
                </thead>
                <tbody>
                  {monitors.map((m) => (
                    <tr key={m._id}>
                      <td data-label="Public">
                        <Switch
                          aria-label={"Publish " + m.name}
                          checked={!!m.showOnStatusPage}
                          onCheckedChange={(v) =>
                            changeMonitor(m._id, "showOnStatusPage", v)
                          }
                        />
                      </td>
                      <td data-label="Monitor">{m.name}</td>
                      <td data-label="Display name">
                        <input
                          aria-label={"Public name for " + m.name}
                          maxLength={60}
                          placeholder={m.name}
                          value={m.publicName || ""}
                          onChange={(e) =>
                            changeMonitor(m._id, "publicName", e.target.value)
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="save-bar">
                <small>{dirty ? "Unsaved changes" : "All changes saved"}</small>
                <button
                  disabled={
                    !!slugError ||
                    availability === "This address is already published." ||
                    busy ||
                    !dirty
                  }
                  type="submit"
                >
                  {busy ? "Saving…" : "Save settings"}
                </button>
              </div>
            </fieldset>
          </form>
          <aside className="preview-pane">
            <small>Live preview</small>
            <h2>{page.title || "Service status"}</h2>
            <p>{page.description}</p>
            <div className="sp-banner">
              {visible.some((m) => m.currentStatus === "down")
                ? visible.every((m) => m.currentStatus === "down")
                  ? "Major outage"
                  : "Partial outage"
                : visible.some((m) => m.currentStatus === "up")
                  ? "All systems operational"
                  : "No data yet"}
            </div>
            <h3>Services</h3>
            {visible.length ? (
              visible.map((m) =>
                history[m._id] ? (
                  <Service
                    key={m._id}
                    monitor={{
                      name: m.publicName || m.name,
                      status: m.currentStatus,
                      ...serviceHistory(history[m._id]),
                    }}
                  />
                ) : (
                  <div key={m._id} className="sp-card">
                    <strong>{m.publicName || m.name}</strong>
                    <Skeleton />
                  </div>
                ),
              )
            ) : (
              <p>No public monitors selected.</p>
            )}
          </aside>
        </div>
      )}
      <p role="status">{notice}</p>
    </main>
  );
}
