import { JsonBlock, Verdict } from "./elements";
import { latency, words, type Trace } from "./types";

export function TraceCard({ trace }: { trace: Trace }) {
  return (
    <div className="trace-details">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="mono break-all">{trace.toolName}</strong><Verdict value={trace.verdict} />
      </div>
      <p className="muted">{trace.reason}</p>
      <JsonBlock value={trace.args} />
      <dl className="definition-grid">
        <div><dt>Threat class</dt><dd>{words(trace.threatClass)}</dd></div>
        <div><dt>Rule</dt><dd className="mono">{trace.ruleId}</dd></div>
        <div><dt>Latency</dt><dd>{latency(trace.latencyMs)}</dd></div>
        <div><dt>Tier</dt><dd className="mono">{trace.tierUsed}</dd></div>
      </dl>
    </div>
  );
}
