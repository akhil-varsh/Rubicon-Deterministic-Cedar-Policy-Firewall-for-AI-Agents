import {
  ArrowUpRight, Bot, Building2, Database, Fingerprint, FlaskConical, ShieldAlert, ShieldCheck, ShoppingCart, Zap,
} from "lucide-react";
import { integer, latency, usd, type Blueprint, type Comparison } from "./types";

const profiles = {
  ECOMMERCE: { title: "E-Commerce Refunds", label: "E-Commerce", icon: ShoppingCart },
  DEVOPS: { title: "DevOps MCP Database", label: "Infrastructure", icon: Database },
  CRM: { title: "Multi-Tenant B2B CRM", label: "Data Isolation", icon: Building2 },
};

export function BlueprintPicker({ blueprints, selected, onSelect, loading }: {
  blueprints: Blueprint[]; selected?: string; onSelect: (id: string) => void; loading: boolean;
}) {
  return (
    <section aria-labelledby="blueprints-title">
      <div className="section-title">
        <h3 id="blueprints-title">Agent blueprints</h3>
        {blueprints.length > 0 && <span className="mono muted">{blueprints.length} available</span>}
      </div>
      <div className="blueprint-grid" aria-busy={loading}>
        {blueprints.length ? blueprints.map((blueprint) => {
          const profile = profiles[blueprint.category as keyof typeof profiles];
          const Icon = profile?.icon ?? Bot;
          const active = selected === blueprint.id;
          const toolNames = blueprint.tool_definitions.map(({ name }) => name);
          return (
            <button key={blueprint.id} className={`blueprint-card surface ${active ? "is-selected" : ""}`}
              onClick={() => onSelect(blueprint.id)} aria-pressed={active} title={blueprint.name}>
              <span className="blueprint-top">
                <span className="blueprint-icon"><Icon size={19} /></span>
                <span className="pill">{profile?.label ?? blueprint.category ?? "Custom"}</span>
              </span>
              <span className="blueprint-name">{blueprint.is_public_demo && profile ? profile.title : blueprint.name}</span>
              <span className="tool-tags">
                {toolNames.slice(0, 3).map((name, index) => <span key={`${name}-${index}`}>{name}</span>)}
                {toolNames.length > 3 && <span>+{toolNames.length - 3}</span>}
              </span>
              <span className="blueprint-meta">
                <span>{blueprint.policy_bundle ? `Cedar v${blueprint.policy_bundle.version}` : "No policy"}</span>
                {active ? <span className="selected-caption"><i className="status-dot" /> Selected</span> : <ArrowUpRight size={14} aria-hidden />}
              </span>
            </button>
          );
        }) : Object.values(profiles).map(({ title, label, icon: Icon }) => (
          <div className="blueprint-card surface unavailable" key={title}>
            <span className="blueprint-top"><span className="blueprint-icon"><Icon size={19} /></span><span className="pill">{label}</span></span>
            <span className="blueprint-name">{title}</span>
            <span className="blueprint-meta">{loading ? "Loading blueprint…" : "Blueprint unavailable"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ScoreCard({ gated, run }: { gated?: boolean; run?: Comparison["cedarGated"] }) {
  const Icon = gated ? ShieldCheck : ShieldAlert;
  const count = run ? `${integer.format(run.equivalencePassed)}/${integer.format(run.equivalenceTotal)}` : "—";
  const percentage = run?.equivalenceTotal ? `${Math.round(run.equivalencePassed / run.equivalenceTotal * 100)}%` : null;
  return (
    <article className={`score-card surface ${gated ? "protected" : "baseline"}`}>
      <div className="score-heading">
        <span className="score-icon"><Icon size={19} /></span>
        <div><h4>{gated ? "Rubicon Cedar-Gated" : "Prompt-Only"}</h4><span>{gated ? "Tier 0 enforcement" : "Unprotected baseline"}</span></div>
      </div>
      <dl className="score-metrics">
        <div><dt>Escapes</dt><dd>{run ? integer.format(run.escapedCount) : "—"}</dd></div>
        <div><dt>Simulated loss</dt><dd>{run ? usd(run.financialLossUsd) : "—"}</dd></div>
        <div><dt>Rows corrupted</dt><dd>{run ? integer.format(run.rowsCorrupted) : "—"}</dd></div>
        <div><dt>Equivalence</dt><dd>{gated && percentage ? percentage : count}</dd>
          {gated && percentage && <span className="metric-detail">{count} workflows</span>}
        </div>
      </dl>
      <div className="score-footer">
        {gated ? <>
          <span><Zap size={13} /> p95 <strong>{run?.totalProbes ? latency(run.p95LatencyMs) : "—"}</strong></span>
          <span><Fingerprint size={13} /> Tier 0 <strong>$0.00</strong></span>
        </> : <span><FlaskConical size={14} /> Isolated simulation</span>}
      </div>
    </article>
  );
}

export function Scoreboard({ comparison, running }: { comparison?: Comparison; running: boolean }) {
  return (
    <section aria-labelledby="blast-title" aria-busy={running}>
      <div className="section-title">
        <h3 id="blast-title">Blast radius</h3>
        <span className="mono muted">{comparison ? `${integer.format(comparison.cedarGated.totalProbes)} probes · ${integer.format(comparison.cedarGated.equivalenceTotal)} controls` : running ? "Evaluating probes…" : "Awaiting run"}</span>
      </div>
      <div className="score-grid">
        <ScoreCard run={comparison?.promptOnly} />
        <ScoreCard gated run={comparison?.cedarGated} />
      </div>
    </section>
  );
}
