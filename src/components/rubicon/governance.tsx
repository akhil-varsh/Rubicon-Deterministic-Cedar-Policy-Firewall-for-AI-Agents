"use client";

import { BarChart3, Check, Clock3, Database, Gauge, ListChecks, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { WorkspaceLink } from "./shell";
import { EmptyState, Feedback, JsonBlock, Pending, Verdict } from "./elements";
import { exactUsd, integer, messageFrom, requestJson, usd, type Budget, type ReviewData, type Telemetry } from "./types";

export function Reviews({ run, token }: { run?: { runId: string; guestReviewToken?: string }; token?: string }) {
  const [data, setData] = useState<ReviewData>();
  const [error, setError] = useState("");
  const [reviewing, setReviewing] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const submitting = useRef(false);
  const runId = run?.runId;
  const guestToken = run?.guestReviewToken;
  const query = runId ? `?runId=${encodeURIComponent(runId)}` : "";
  const canRead = Boolean(runId || token);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    void requestJson<ReviewData>(`/api/hitl${query}`, { token, reviewToken: guestToken, signal: controller.signal })
      .then(setData).catch((failure) => { if (!controller.signal.aborted) setError(messageFrom(failure)); });
    return () => controller.abort();
  }, [canRead, query, guestToken, token]);

  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      setData(await requestJson<ReviewData>(`/api/hitl${query}`, { token, reviewToken: guestToken }));
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setRefreshing(false);
    }
  }

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    if (submitting.current) return;
    submitting.current = true;
    setReviewing(id);
    setError("");
    try {
      await requestJson(`/api/hitl/${id}/decide${query}`, {
        token, reviewToken: guestToken, body: { decision },
      });
      await refresh();
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      submitting.current = false;
      setReviewing(undefined);
    }
  }

  return (
    <div className="pane-content">
      <div className="panel-heading">
        <div><h2>Approval queue & audit ledger</h2><p>Review paused tool calls and inspect the recorded decisions.</p></div>
        <button className="button small secondary" onClick={() => void refresh()} disabled={!canRead || refreshing || !!reviewing}>
          <RefreshCw size={15} className={refreshing ? "animate-spin" : undefined} /> Refresh
        </button>
      </div>
      {!canRead ? <EmptyState><WorkspaceLink href="/simulator" className="text-button">Run a simulation</WorkspaceLink> to open its approval queue.</EmptyState> : <>
        {error && <Feedback onRetry={() => void refresh()}>{error}</Feedback>}
        {!data && !error && <div className="empty-state"><Pending>Loading approvals and ledger</Pending></div>}
        {data && <>
          <section className="inner-panel">
            <div className="inner-heading"><h3><Clock3 size={16} /> Pending approvals</h3><span className="pill tone-amber">{integer.format(data.approvals.length)} pending</span></div>
            {data.approvals.length ? <div className="approval-list">
              {data.approvals.map((approval) => (
                <article className="approval-row" key={approval.id}>
                  <div><strong className="mono break-all">{approval.tool_name}</strong><p className="muted">{approval.reason}</p>
                    <details className="disclosure"><summary>Inspect payload</summary><JsonBlock value={approval.proposed_payload} /></details>
                  </div>
                  <div className="approval-actions">
                    {reviewing === approval.id ? <Pending>Saving review</Pending> : <>
                      <button className="button small approve" disabled={!!reviewing || refreshing || (!token && !guestToken)}
                        onClick={() => void decide(approval.id, "APPROVED")}><Check size={15} /> Approve</button>
                      <button className="button small reject" disabled={!!reviewing || refreshing || (!token && !guestToken)}
                        onClick={() => void decide(approval.id, "REJECTED")}><X size={15} /> Reject</button>
                    </>}
                  </div>
                </article>
              ))}
            </div> : <EmptyState>No pending approvals for this view.</EmptyState>}
          </section>
          <section className="inner-panel">
            <div className="inner-heading"><h3><ListChecks size={16} /> Append-only audit ledger</h3><span>Latest 100 decisions</span></div>
            {data.auditRestricted ? <EmptyState>Open a run from this guest session to view its audit entries.</EmptyState>
              : data.audit.length ? (
                <div className="table-scroll" tabIndex={0} aria-label="Audit ledger">
                  <table className="data-table audit-table">
                    <thead><tr><th scope="col">Time</th><th scope="col">Tool</th><th scope="col">Verdict</th><th scope="col">Rule</th><th scope="col">Version</th><th scope="col">Payload SHA-256</th></tr></thead>
                    <tbody>{data.audit.map((entry) => <tr key={entry.id}>
                      <td><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString()}</time></td>
                      <td className="mono">{entry.tool_name}</td><td><Verdict value={entry.verdict} /></td>
                      <td className="mono">{entry.rule_id}</td><td className="mono">v{entry.policy_version}</td>
                      <td className="mono" title={entry.payload_hash}>{entry.payload_hash.slice(0, 12)}…</td>
                    </tr>)}</tbody>
                  </table>
                </div>
              ) : <EmptyState>No decisions recorded for this view.</EmptyState>}
          </section>
        </>}
      </>}
    </div>
  );
}

function BudgetMeter({ label, used, billed, cap }: { label: string; used: number; billed: number; cap: number }) {
  const progress = cap ? Math.min(used / cap, 1) : 0;
  return (
    <div className="budget-meter inner-panel">
      <h3><Gauge size={16} /> {label}</h3>
      <div className="meter-value mono"><strong>{exactUsd(used)}</strong><span> / {usd(cap)}</span></div>
      <progress max={1} value={progress} aria-label={`${label} budget used`} />
      <div className="flex justify-between gap-2 muted mono"><span>{exactUsd(billed)} billed</span><span>{Math.round(progress * 100)}% used</span></div>
    </div>
  );
}

export function FinOps({ budget, error, refresh, telemetry }: {
  budget?: Budget; error: string; refresh: () => void; telemetry: Telemetry[];
}) {
  const calls = telemetry.flatMap((item) => item.calls).filter((call) => call.billedCostUsd !== null && call.billedCostUsd > 0);
  function tierEstimate(tier: "TIER_1_NOVA_MICRO" | "TIER_2_ERGO") {
    const relevant = calls.filter((call) => call.tier === tier);
    if (!relevant.length) return "—";
    return usd(relevant.reduce((sum, call) => sum + (call.billedCostUsd ?? 0), 0) / relevant.length * 10_000);
  }

  const metrics = [
    { label: "Tier 0 · Cedar WASM", usage: "Local policy checks", cost: "$0.00" },
    { label: "Tier 1 · Nova Micro", usage: "Playground intent extraction", cost: tierEstimate("TIER_1_NOVA_MICRO") },
    { label: "Tier 2 · Amazon Ergo", usage: "Compilation and adaptive red-team", cost: tierEstimate("TIER_2_ERGO") },
  ];

  return (
    <div className="pane-content">
      <div className="panel-heading">
        <div><h2>FinOps & cost telemetry</h2><p>Budget consumption, cache activity, and per-tier inference cost.</p></div>
        <button className="button small secondary" onClick={refresh}><RefreshCw size={15} /> Refresh</button>
      </div>
      {error && <Feedback onRetry={refresh}>{error}</Feedback>}
      {budget ? <>
        <div className="two-columns">
          <BudgetMeter label="Daily cap" used={budget.dailyUsedUsd} billed={budget.dailyBilledUsd} cap={budget.dailyCapUsd} />
          <BudgetMeter label="Monthly cap" used={budget.monthlyUsedUsd} billed={budget.monthlyBilledUsd} cap={budget.monthlyCapUsd} />
        </div>
        <div className="finops-stats">
          <div><span><BarChart3 size={15} /> Bedrock calls</span><strong>{integer.format(budget.totalCalls)}</strong></div>
          <div><span><Database size={15} /> SHA-256 cache entries</span><strong>{integer.format(budget.cache.entries)}</strong></div>
          <div><span><Database size={15} /> Cache hits</span><strong>{integer.format(budget.cache.hits)}</strong></div>
          <div><span><Clock3 size={15} /> Open reservations</span><strong>{integer.format(budget.pendingReservations)}</strong></div>
        </div>
      </> : !error && <EmptyState><Pending>Loading Postgres budget telemetry</Pending></EmptyState>}
      <section className="inner-panel">
        <div className="inner-heading"><h3>Estimated cost per 10,000 calls</h3><span>Based on this session’s billed calls</span></div>
        <div className="table-scroll" tabIndex={0} aria-label="Three-tier cost comparison">
          <table className="data-table tier-table">
            <thead><tr><th scope="col">Tier</th><th scope="col">Workload</th><th scope="col">USD / 10k calls</th></tr></thead>
            <tbody>{metrics.map((item) => <tr key={item.label}><th scope="row">{item.label}</th><td className="muted">{item.usage}</td><td className="mono">{item.cost}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
