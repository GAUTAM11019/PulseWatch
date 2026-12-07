import { useEffect, useState } from "react";
import { Skeleton as Placeholder } from "./components/ui/skeleton";
import { Activity, CircleAlert, CircleHelp } from "lucide-react";
import { Brand } from "./components/ui/Workspace";
import { Link, useParams } from "react-router-dom";
import { ThemeSwitch } from "./Landing";
import { statusRequest } from "./statusApi";
import "./status.css";

const labels = {
  up: "Operational",
  down: "Down",
  unknown: "No data",
  operational: "All systems operational",
  partial_outage: "Partial outage",
  major_outage: "Major outage",
  no_data: "No data yet",
};
function dateTime(value) {
  return new Date(value).toLocaleString();
}
function relative(value) {
  const minutes = Math.round((new Date(value) - Date.now()) / 60000);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  if (Math.abs(minutes) < 1440)
    return formatter.format(Math.round(minutes / 60), "hour");
  return formatter.format(Math.round(minutes / 1440), "day");
}
export function Timeline({ updates }) {
  if (!updates.length) return <p>No updates posted.</p>;
  return (
    <ol className="sp-timeline">
      {updates.map((u, i) => (
        <li key={u._id || i}>
          <strong className="sp-label">{u.status}</strong>
          <time dateTime={u.createdAt}>
            {relative(u.createdAt)} · {dateTime(u.createdAt)}
          </time>
          <p>{u.message}</p>
        </li>
      ))}
    </ol>
  );
}
export function Skeleton() {
  return (
    <div
      className="sp-skeleton"
      role="status"
      aria-label="Loading status information"
    >
      <Placeholder />
      <Placeholder />
      <Placeholder />
    </div>
  );
}
export function Service({ monitor }) {
  const [day, setDay] = useState(null);
  function detail(d) {
    return (
      d.date +
      " · " +
      (d.uptime === null
        ? "No data · 0 checks"
        : d.uptime + "% uptime · " + d.checks + " checks")
    );
  }
  return (
    <article className="sp-card">
      <div className="sp-row">
        <h3>{monitor.name}</h3>
        <span className="sp-pill" data-state={monitor.status}>
          {labels[monitor.status]}
        </span>
      </div>
      <p>
        {monitor.uptime90d === null
          ? "No checks in the last 90 days"
          : monitor.uptime90d.toFixed(2) + "% uptime over 90 days"}
      </p>
      <div
        className="sp-bars"
        onMouseLeave={() => setDay(null)}
        onBlur={() => setDay(null)}
      >
        {monitor.days.map((d) => (
          <button
            type="button"
            key={d.date}
            aria-label={detail(d)}
            data-state={
              d.uptime === null
                ? "unknown"
                : d.uptime === 100
                  ? "up"
                  : d.uptime >= 95
                    ? "degraded"
                    : "down"
            }
            onFocus={() => setDay(d)}
            onMouseEnter={() => setDay(d)}
            onClick={() => setDay(d)}
          />
        ))}
      </div>
      <div className="sp-scale">
        <span>90 days ago</span>
        <span>Today</span>
      </div>
      <small className="bar-detail" role={day ? "tooltip" : undefined}>
        {day ? detail(day) : " "}
      </small>
    </article>
  );
}
function StatusView({ slug }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let timer, controller;
    function stop() {
      clearTimeout(timer);
      controller?.abort();
    }
    async function refresh() {
      stop();
      if (document.hidden) return;
      const request = new AbortController();
      controller = request;
      try {
        const result = await statusRequest(
          "public/status/" + encodeURIComponent(slug),
          { signal: request.signal, publicPage: true },
        );
        if (!request.signal.aborted) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (!request.signal.aborted) {
          if (err.status === 404) setData(null);
          setError(err);
        }
      } finally {
        if (!request.signal.aborted) timer = setTimeout(refresh, 60000);
      }
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [slug, retry]);
  useEffect(() => {
    const original = document.title;
    document.title = data ? data.page.title + " Status" : "Service status";
    return () => {
      document.title = original;
    };
  }, [data]);
  return (
    <main className="sp-public">
      <div className="sp-wrap">
        <div className="sp-row sp-top">
          <Link to="/">
            <Brand />
          </Link>
          <ThemeSwitch />
        </div>
        {error && data && (
          <p role="alert">
            Couldn’t refresh status. Showing the last update.{" "}
            <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
          </p>
        )}
        {error && !data ? (
          <section>
            <h1>
              {error.status === 404
                ? "This status page doesn’t exist or isn’t public"
                : "Unable to load service status"}
            </h1>
            <button onClick={() => setRetry((n) => n + 1)}>Retry</button>{" "}
            <Link to="/">Go to PulseWatch</Link>
          </section>
        ) : !data ? (
          <Skeleton />
        ) : (
          <>
            <header>
              <h1>{data.page.title}</h1>
              {data.page.description && <p>{data.page.description}</p>}
              <small>
                <i className="sp-live" /> Last updated{" "}
                <time dateTime={data.generatedAt}>
                  {relative(data.generatedAt)}
                </time>
              </small>
            </header>
            <div className="sp-banner" data-state={data.overall}>
              {data.overall === "operational" ? (
                <Activity />
              ) : data.overall === "no_data" ? (
                <CircleHelp />
              ) : (
                <CircleAlert />
              )}
              <span data-state={data.overall} className="sp-pill">
                {labels[data.overall]}
              </span>
              <small>
                {data.monitors.length}{" "}
                {data.monitors.length === 1 ? "service" : "services"} monitored
              </small>
            </div>
            {!!data.activeIncidents.length && (
              <section>
                <h2>Active incidents</h2>
                {data.activeIncidents.map((i, k) => (
                  <article className="sp-card" key={k}>
                    <div className="sp-row">
                      <h3>{i.monitorName}</h3>
                      <span className="sp-pill sp-label">{i.status}</span>
                    </div>
                    <small>Started {dateTime(i.startedAt)}</small>
                    <Timeline updates={i.updates} />
                  </article>
                ))}
              </section>
            )}
            <section>
              <h2>Services</h2>
              {data.monitors.map((m, i) => (
                <Service key={i} monitor={m} />
              ))}
            </section>
            <section>
              <h2>Past incidents</h2>
              <p>Last 30 days</p>
              {data.recentIncidents.length ? (
                Object.entries(
                  Object.groupBy(data.recentIncidents, (i) =>
                    new Date(i.resolvedAt).toLocaleDateString(),
                  ),
                ).map(([day, list]) => (
                  <div key={day}>
                    <h3>{day}</h3>
                    {list.map((i, k) => (
                      <details className="sp-card" key={k}>
                        <summary>
                          {i.monitorName} · Resolved {dateTime(i.resolvedAt)} ·{" "}
                          {Math.floor(i.durationSeconds / 3600)}h{" "}
                          {Math.floor(i.durationSeconds / 60) % 60}m
                        </summary>
                        <Timeline updates={i.updates} />
                        {i.postMortem && (
                          <>
                            <h3>Post-mortem</h3>
                            <blockquote>{i.postMortem}</blockquote>
                          </>
                        )}
                      </details>
                    ))}
                  </div>
                ))
              ) : (
                <p>No resolved incidents in this period.</p>
              )}
            </section>
          </>
        )}
        <footer>
          <Link to="/">
            Powered by <Brand />
          </Link>
        </footer>
      </div>
    </main>
  );
}
export default function PublicStatus() {
  const { slug } = useParams();
  return <StatusView key={slug} slug={slug} />;
}
