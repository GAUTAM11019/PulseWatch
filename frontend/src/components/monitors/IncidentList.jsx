import { useState } from "react";
import {
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";
import IncidentEditor from "../../IncidentEditor";
import { Badge } from "../ui/Workspace";

const columns = [{ accessorKey: "startedAt" }, { accessorKey: "failureCount" }];
export function duration(start, end) {
  const minutes = Math.max(
    0,
    Math.floor((new Date(end) - new Date(start)) / 60000),
  );
  return minutes < 60
    ? minutes + "m"
    : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
export default function IncidentList({ monitorId, incidents }) {
  const [filter, setFilter] = useState("all");
  const table = useReactTable({
    data:
      filter === "all"
        ? incidents
        : incidents.filter((i) => i.status === filter),
    columns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      sorting: [{ id: "startedAt", desc: true }],
      pagination: { pageSize: 25, pageIndex: 0 },
    },
    autoResetPageIndex: false,
  });
  return (
    <>
      <div className="pw-row">
        <select
          aria-label="Filter incidents"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            table.setPageIndex(0);
          }}
        >
          {["all", "open", "resolved"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="Sort incidents"
          onChange={(e) =>
            table.setSorting([{ id: e.target.value, desc: true }])
          }
        >
          <option value="startedAt">Most recent</option>
          <option value="failureCount">Most failures</option>
        </select>
      </div>
      {table.getRowModel().rows.map(({ original: i }) => (
        <details className="sp-card" key={i._id}>
          <summary>
            <Badge state={i.status} /> {new Date(i.startedAt).toLocaleString()}
          </summary>
          <dl className="detail-stats">
            <div>
              <dt>Resolved</dt>
              <dd>
                {i.resolvedAt
                  ? new Date(i.resolvedAt).toLocaleString()
                  : "Ongoing"}
              </dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{duration(i.startedAt, i.resolvedAt || Date.now())}</dd>
            </div>
            <div>
              <dt>Failures</dt>
              <dd>{i.failureCount}</dd>
            </div>
          </dl>
          <IncidentEditor monitorId={monitorId} incident={i} />
        </details>
      ))}
      {!table.getRowModel().rows.length && <p>No incidents in this view.</p>}
      {table.getPageCount() > 1 && (
        <div className="pw-row">
          <button
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            Previous
          </button>
          <button
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
