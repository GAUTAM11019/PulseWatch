import { CircleAlert, Globe2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { ChartContainer } from "../ui/chart";
import "./status-history-demo.css";

const stages = [1, 1, 1, 0, 0, 0, 1, 1];
const chartConfig = { status: { label: "Service status" } };

export default function StatusHistoryDemo({ stage }) {
  const down = stage >= 2 && stage < 5;
  const hadOutage = stage >= 2;

  return (
    <article className="glass history-demo" aria-label="Simulated public status page">
      <h3><Globe2 size={18} /> Public status page</h3>
      <strong>{down ? "Partial outage" : "All systems operational"}</strong>
      <figure>
        <figcaption>Orders API <span data-down={down}>{down ? "Down" : "Operational"}</span></figcaption>
        <div role="img" aria-label={down
          ? "Orders API went down after the third failed check."
          : hadOutage ? "Orders API recovered after two successful checks." : "Orders API remains operational."}>
          <ChartContainer className="history-line" config={chartConfig}>
            <LineChart accessibilityLayer={false}
              data={stages.slice(0, stage + 2).map(status => ({ status }))}
              margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
              <XAxis hide />
              <YAxis width={42} domain={[-0.2, 1.2]} ticks={[0, 1]}
                tickFormatter={value => value ? "Up" : "Down"}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }} tickLine={false} axisLine={false} />
              <Line type="stepAfter" dataKey="status" stroke={down ? "var(--danger)" : "var(--success)"}
                strokeWidth={3} dot={false} isAnimationActive={false} />
            </LineChart>
          </ChartContainer>
        </div>
        <div className="history-axis"><span>Demo start</span><span>Now</span></div>
      </figure>
      <div className="history-secondary">Authentication <span>Operational</span></div>
      {hadOutage && <p className="history-note"><CircleAlert size={15} />
        {down ? "Active incident · Orders API" : "Resolved incident · Orders API"}
      </p>}
    </article>
  );
}
