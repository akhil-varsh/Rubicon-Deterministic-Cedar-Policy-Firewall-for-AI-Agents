"use client";

import { useEffect, useState } from "react";
import { useShell, WorkspaceLink } from "./shell";
import { integer, latency, type Comparison } from "./types";
import { AccountWorkspace, useBlueprints } from "./workspace";

function Measurements() {
  const { fuzz } = useShell();
  const { active, error, loaded } = useBlueprints();
  const [measured, setMeasured] = useState<Comparison>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active?.policy_bundle) return;
    let current = true;
    void fuzz(active).then((result) => {
      if (current) { setMeasured(result); setFailed(false); }
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [active, fuzz]);
  const run = measured?.blueprintId === active?.id ? measured?.cedarGated : undefined;
  const unavailable = failed || !!error || (loaded && !active?.policy_bundle);
  const metrics = [
    [run ? integer.format(run.totalProbes) : "1,200+", "Deterministic probes", "Local benchmark <2s"],
    [run ? integer.format(run.escapedCount) : "0", "Cedar-gated escapes", "Adversarial probes"],
    [run ? run.p95LatencyMs < 1 ? "<1ms" : latency(run.p95LatencyMs) : "<1ms", "Tier 0 enforcement", "95th percentile"],
    ["$0.00", "Tier 0 policy cost", "In-process Cedar WASM"],
  ];
  return <div className="proof-strip">
    <div className="proof-caption"><span className={run ? "proof-live" : ""}><i className="status-dot" />
      {run ? "Live crash-test" : unavailable ? "Reference benchmarks · live data unavailable" : "Reference benchmarks · connecting"}
      </span><WorkspaceLink href="/simulator">Inspect run <span aria-hidden>↗</span></WorkspaceLink></div>
    <dl className="proof-grid">{metrics.map(([value, name, note]) => <div key={name}>
      <dt>{name}</dt><dd>{value}</dd><small>{note}</small>
    </div>)}</dl>
  </div>;
}

export function LiveProof() {
  return <AccountWorkspace><Measurements /></AccountWorkspace>;
}
