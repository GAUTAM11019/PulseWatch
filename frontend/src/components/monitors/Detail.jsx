import { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { ChartContainer } from "../ui/chart";
import { Tabs } from "radix-ui";
import { formatDistanceToNow } from "date-fns";
import { Badge, Modal } from "../ui/Workspace";
import IncidentList from "./IncidentList";
import { Service, Skeleton } from "../../PublicStatus";

const DAY = 86400000;
const pretty = (t) => new Date(t).toLocaleString();
import { uptime, serviceHistory } from "./metrics";
const columns = [
  {
    accessorKey: "createdAt",
    header: "Time",
    cell: (c) => pretty(c.getValue()),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: (c) => <Badge state={c.getValue()} />,
  },
  {
    accessorKey: "statusCode",
    header: "HTTP",
    cell: (c) => <code>{c.getValue() ?? "—"}</code>,
  },
  {
    accessorKey: "responseTimeMs",
    header: "Response time",
    cell: (c) => (
      <>
        <meter
          min="0"
          max={Math.max(1000, c.getValue())}
          value={c.getValue()}
        />{" "}
        {c.getValue()} ms
      </>
    ),
  },
  {
    accessorFn: (c) =>
      [
        c.errorMessage,
        c.bodyTruncated && "Response body reached the 1 MiB limit.",
      ]
        .filter(Boolean)
        .join(" "),
    id: "reason",
    header: "Failure reason",
  },
];
function History({ checks }) {
  const [filter, setFilter] = useState("all");
  const data =
    filter === "all" ? checks : checks.filter((c) => c.status === filter);
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25, pageIndex: 0 } },
    autoResetPageIndex: false,
  });
  function exportCsv() {
    const cell = (v) =>
      '"' +
      String(v ?? "")
        .replace(/^[=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const rows = table
      .getSortedRowModel()
      .rows.map((r) => columns.map((c) => r.getValue(c.id || c.accessorKey)));
    const url = URL.createObjectURL(
      new Blob(
        [
          [columns.map((c) => c.header), ...rows]
            .map((r) => r.map(cell).join(","))
            .join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "check-history.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <div className="pw-row">
        <select
          aria-label="Filter history"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            table.setPageIndex(0);
          }}
        >
          {["all", "up", "down"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button onClick={exportCsv}>Export CSV</button>
      </div>
      <table className="pw-table">
        <thead>
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h) => (
                <th key={h.id}>
                  <button onClick={h.column.getToggleSortingHandler()}>
                    {h.column.columnDef.header} ↕
                  </button>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr key={r.id}>
              {r.getVisibleCells().map((c) => (
                <td key={c.id} data-label={c.column.columnDef.header}>
                  {flexRender(c.column.columnDef.cell, c.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!data.length && <p>No checks match this view.</p>}
      <div className="pw-row">
        <button
          disabled={!table.getCanPreviousPage()}
          onClick={() => table.previousPage()}
        >
          Previous
        </button>
        <span>Page {table.getState().pagination.pageIndex + 1}</span>
        <button
          disabled={!table.getCanNextPage()}
          onClick={() => table.nextPage()}
        >
          Next
        </button>
      </div>
    </>
  );
}
function Overview({ monitor, checks, incidents }) {
  const [range, setRange] = useState("24h");
  const now = Date.now();
  const points = checks
    .filter(
      (c) =>
        now - new Date(c.createdAt) <
        { "1h": DAY / 24, "24h": DAY, "7d": 7 * DAY, "30d": 30 * DAY }[range],
    )
    .slice()
    .reverse();
  const values = points
    .map((c) => c.responseTimeMs)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const avg = values.length
    ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
    : null;
  const p95 = values[Math.ceil(values.length * 0.95) - 1];
  const groups = Map.groupBy(checks, (c) =>
    new Date(c.createdAt).toLocaleDateString(),
  );
  const service = serviceHistory(checks, now);
  return (
    <>
      <div className="pw-row">
        <h3>Response time</h3>
        <select
          aria-label="Chart range"
          value={range}
          onChange={(e) => setRange(e.target.value)}
        >
          {["1h", "24h", "7d", "30d"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      <strong className="big-value">
        {monitor.latestResponseTimeMs ?? "—"} <small>ms</small>
      </strong>
      {points.length ? (
        <ChartContainer
          className="latency-chart"
          config={{
            responseTimeMs: { label: "Latency", color: "var(--success)" },
          }}
        >
          <AreaChart data={points}>
            <defs>
              <linearGradient id="latency" x2="0" y2="1">
                <stop stopColor="#a3e800" stopOpacity=".55" />
                <stop offset="100%" stopColor="#a3e800" stopOpacity="0" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 5" />
            <XAxis
              dataKey="createdAt"
              tickFormatter={(v) =>
                formatDistanceToNow(new Date(v), { addSuffix: true })
              }
              minTickGap={48}
            />
            <YAxis unit="ms" width={64} />
            <Tooltip
              labelFormatter={pretty}
              formatter={(v, n, item) => [
                v + " ms · HTTP " + (item.payload.statusCode ?? "—"),
                "Latency",
              ]}
            />
            <ReferenceLine y={avg} label="Avg" strokeDasharray="4 4" />
            <ReferenceLine y={p95} label="p95" strokeDasharray="2 3" />
            <Area
              dataKey="responseTimeMs"
              type="monotone"
              stroke="var(--color-responseTimeMs)"
              fill="url(#latency)"
              dot={(p) =>
                p.payload.status === "down" ? (
                  <circle
                    key={p.index}
                    cx={p.cx}
                    cy={p.cy}
                    r={3}
                    fill="#ff4d4f"
                  />
                ) : (
                  <g key={p.index} />
                )
              }
            />
          </AreaChart>
        </ChartContainer>
      ) : (
        <p>No checks in this period.</p>
      )}
      <dl className="detail-stats">
        {Object.entries({
          Uptime: uptime(points),
          Average: avg == null ? "—" : avg + " ms",
          p95: p95 == null ? "—" : p95 + " ms",
          Maximum: values.length ? values.at(-1) + " ms" : "—",
          "Checks today":
            groups.get(new Date().toLocaleDateString())?.length || 0,
          "Last incident": incidents?.[0]
            ? pretty(incidents[0].startedAt)
            : "—",
        }).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <Service
        monitor={{
          name: "90-day uptime",
          status: monitor.currentStatus,
          ...service,
        }}
      />
    </>
  );
}
export default function Detail({
  monitor,
  checks,
  incidents,
  settings,
  onClose,
  initialTab,
  error,
  retry,
}) {
  return (
    <Modal title={monitor.name} onClose={onClose}>
      <Badge state={monitor.isPaused ? "paused" : monitor.currentStatus} />
      <p className="url">{monitor.url}</p>
      <Tabs.Root defaultValue={initialTab}>
        <Tabs.List className="pw-tabs" aria-label="Monitor details">
          {["Overview", "History", "Incidents", "Settings"].map((t) => (
            <Tabs.Trigger value={t} key={t}>
              {t}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {error && (
          <p role="alert">
            {error} <button onClick={retry}>Retry</button>
          </p>
        )}
        <Tabs.Content value="Overview">
          {checks ? (
            <Overview monitor={monitor} checks={checks} incidents={incidents} />
          ) : (
            !error && <Skeleton />
          )}
        </Tabs.Content>
        <Tabs.Content value="History">
          {checks ? <History checks={checks} /> : !error && <Skeleton />}
        </Tabs.Content>
        <Tabs.Content value="Incidents">
          {incidents ? (
            <IncidentList monitorId={monitor._id} incidents={incidents} />
          ) : (
            !error && <Skeleton />
          )}
        </Tabs.Content>
        <Tabs.Content value="Settings">{settings}</Tabs.Content>
      </Tabs.Root>
    </Modal>
  );
}
