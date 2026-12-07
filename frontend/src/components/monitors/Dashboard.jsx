import { useEffect, useState } from "react";
import {
  Activity,
  Radio,
  Server,
  PauseCircle,
  TriangleAlert,
  Plus,
  Search,
  LayoutGrid,
  List,
  Copy,
  Play,
  Pause,
  MoreHorizontal,
  Trash2,
  Settings,
  Bell,
  RefreshCw,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { motion, useReducedMotion } from "framer-motion";
import { LineChart, Line } from "recharts";
import { toast } from "sonner";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
} from "../ui/select";
import { Button } from "../ui/button";
import { ChartContainer } from "../ui/chart";
import { Badge } from "../ui/Workspace";
import { Skeleton } from "../../PublicStatus";
import { uptime } from "./metrics";

export default function Dashboard({
  monitors,
  history,
  incidents,
  loading,
  error,
  retry,
  add,
  open,
  check,
  pause,
  remove,
  checking,
  updating,
}) {
  const [query, setQuery] = useState(""),
    [filter, setFilter] = useState("All"),
    [sort, setSort] = useState("Newest"),
    [grid, setGrid] = useState(false);
  const reduced = useReducedMotion();
  const state = (m) => (m.isPaused ? "paused" : m.currentStatus);
  const shown = monitors
    .filter(
      (m) =>
        (filter === "All" || state(m) === filter.toLowerCase()) &&
        (m.name + " " + m.url).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Name"
        ? a.name.localeCompare(b.name)
        : sort === "Latency"
          ? (b.latestResponseTimeMs ?? -1) - (a.latestResponseTimeMs ?? -1)
          : new Date(b.createdAt) - new Date(a.createdAt),
    );
  const counts = [
    monitors.length,
    ...["up", "down", "paused"].map(
      (s) => monitors.filter((m) => state(m) === s).length,
    ),
    monitors.every((m) => incidents[m._id])
      ? monitors.reduce(
          (n, m) =>
            n + incidents[m._id].filter((i) => i.status === "open").length,
          0,
        )
      : "—",
  ];
  const [baseline, setBaseline] = useState(null);
  const snapshot = counts.join(",");
  useEffect(() => {
    if (!loading && !error && !snapshot.includes("—"))
      setBaseline((previous) => previous ?? snapshot.split(",").map(Number));
  }, [loading, error, snapshot]);
  return (
    <main className="pw-main">
      <div className="pw-row page-title">
        <h1>Dashboard</h1>
        <Button className="primary" onClick={add}>
          <Plus /> Add monitor
        </Button>
      </div>
      <section className="stats" aria-label="Monitoring summary">
        {["Total monitors", "Healthy", "Down", "Paused", "Open incidents"].map(
          (s, i) => {
            const Icon = [Server, Activity, Radio, PauseCircle, TriangleAlert][
              i
            ];
            return (
              <div
                key={s}
                className={"stat stat-" + i + (counts[i] > 0 ? " nonzero" : "")}
              >
                <div>
                  <Icon size={17} />
                  {s}
                </div>
                <strong>{loading ? "—" : counts[i]}</strong>
                <small className="stat-delta">
                  {baseline && Number.isFinite(counts[i])
                    ? (counts[i] >= baseline[i] ? "+" : "") +
                      (counts[i] - baseline[i]) +
                      " since opening"
                    : "Awaiting baseline"}
                </small>
              </div>
            );
          },
        )}
      </section>
      <section className="monitor-panel">
        <div className="pw-row">
          <h2>
            Monitors <small>{monitors.length}</small>
          </h2>
          <div className="view-mode">
            {[List, LayoutGrid].map((Icon, i) => (
              <button
                key={i}
                aria-label={i ? "Grid view" : "List view"}
                aria-pressed={grid === !!i}
                onClick={() => setGrid(!!i)}
              >
                <Icon size={17} />
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar">
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Search monitors"
              placeholder="Search monitors…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="chips">
            {["All", "Up", "Down", "Paused"].map((s) => (
              <button
                aria-pressed={filter === s}
                onClick={() => setFilter(s)}
                key={s}
              >
                {s}
              </button>
            ))}
          </div>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger aria-label="Sort monitors">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["Newest", "Name", "Latency"].map((v) => (
                <SelectItem key={v} value={v}>
                  {v}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {error && (
          <p role="alert">
            {error} <button onClick={retry}>Retry</button>
          </p>
        )}
        {loading ? (
          <Skeleton />
        ) : !shown.length ? (
          <div className="empty">
            <Radio size={32} />
            <h3>
              {monitors.length ? "No matching monitors" : "No monitors yet"}
            </h3>
            <p>
              {monitors.length
                ? "Try another search or filter."
                : "Add your first endpoint to start tracking availability."}
            </p>
            <button
              onClick={
                monitors.length
                  ? () => {
                      setQuery("");
                      setFilter("All");
                    }
                  : add
              }
            >
              {monitors.length ? "Clear filters" : "Add monitor"}
            </button>
          </div>
        ) : (
          <div className={grid ? "cards grid" : "cards"}>
            {shown.map((m) => {
              const checks = history[m._id],
                recent = checks?.slice(0, 24).reverse() || [];
              return (
                <motion.article
                  key={m._id}
                  initial={reduced ? false : { opacity: 0.8, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="monitor"
                  onClick={() => open(m, "Overview")}
                >
                  <div className="monitor-id">
                    <button
                      className="monitor-name"
                      onClick={(e) => {
                        e.stopPropagation();
                        open(m, "Overview");
                      }}
                    >
                      {m.name}
                    </button>
                    <div className="address">
                      <span className="url">{m.url}</span>
                      <button
                        aria-label="Copy URL"
                        onClick={async (e) => {
                          e.stopPropagation();
                          try {
                            await navigator.clipboard.writeText(m.url);
                            toast.success("URL copied");
                          } catch {
                            toast.error("Unable to copy URL");
                          }
                        }}
                      >
                        <Copy size={13} />
                      </button>
                    </div>
                    <div className="flags">
                      <Badge state={state(m)} />
                      {m.webhookConfigured && (
                        <small>
                          <Bell size={12} /> Alerts enabled
                        </small>
                      )}
                      {m.showOnStatusPage && <small>Public</small>}
                      {!!m.assertions?.length && (
                        <small>{m.assertions.length} assertions</small>
                      )}
                    </div>
                  </div>
                  <dl className="monitor-data">
                    {[
                      [
                        "Latency",
                        m.latestResponseTimeMs == null
                          ? "—"
                          : m.latestResponseTimeMs + " ms",
                      ],
                      ["HTTP", m.latestStatusCode ?? "—"],
                      ...[
                        [1, "24h"],
                        [7, "7d"],
                      ].map(([d, l]) => [
                        l + " uptime",
                        uptime(
                          checks?.filter(
                            (c) =>
                              Date.now() - new Date(c.createdAt) < d * 86400000,
                          ),
                        ),
                      ]),
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {recent.length > 1 && (
                    <div className="spark">
                      <ChartContainer
                        className="mini-chart"
                        config={{
                          responseTimeMs: {
                            label: "Latency",
                            color: "var(--success)",
                          },
                        }}
                      >
                        <LineChart data={recent}>
                          <Line
                            type="monotone"
                            dataKey="responseTimeMs"
                            dot={false}
                            stroke="var(--color-responseTimeMs)"
                            strokeWidth={2}
                          />
                        </LineChart>
                      </ChartContainer>
                    </div>
                  )}
                  <div
                    className="controls"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      disabled={checking === m._id || m.isPaused}
                      onClick={() => check(m._id)}
                    >
                      <RefreshCw size={14} />{" "}
                      {checking === m._id ? "Checking…" : "Check now"}
                    </button>
                    <button
                      aria-label={m.isPaused ? "Resume" : "Pause"}
                      onClick={() => pause(m)}
                      disabled={updating === m._id}
                    >
                      {m.isPaused ? <Play size={15} /> : <Pause size={15} />}
                    </button>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger aria-label="Monitor actions">
                        <MoreHorizontal size={16} />
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content className="pw-menu" align="end">
                          <DropdownMenu.Item
                            onSelect={() => open(m, "Settings")}
                          >
                            <Settings /> Edit monitor
                          </DropdownMenu.Item>
                          <DropdownMenu.Item onSelect={() => open(m, "Alerts")}>
                            <Bell /> Edit alerts
                          </DropdownMenu.Item>
                          <DropdownMenu.Item onSelect={() => remove(m._id)}>
                            <Trash2 /> Delete
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
