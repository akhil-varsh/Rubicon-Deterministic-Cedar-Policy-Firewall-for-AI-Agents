"use client";

import { ReactFlow, Background, BackgroundVariant, Controls, Handle, MiniMap, Position, type Node, type NodeProps, type Edge } from "@xyflow/react";
import {
  ArrowRight, Bot, CheckCircle2, Clock3, Crosshair, Database, Filter, ShieldBan, ShieldCheck, type LucideIcon,
} from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { TraceCard } from "./trace-card";
import { EmptyState, Verdict } from "./elements";
import { integer, latency, words, type Comparison } from "./types";

type VerdictFilter = "ALL" | "ALLOW" | "DENY" | "HITL_PAUSE";
type Tone = "mint" | "neutral" | "amber" | "rose";
const edgeColor: Record<Tone, string> = { mint: "#10b981", rose: "#f43f5e", amber: "#f59e0b", neutral: "#52525b" };

type GraphNode = Node<{
  title: string; caption: string; Icon: LucideIcon;
  tone?: Tone; count?: number; outcome?: boolean; vertical: boolean;
}, "rubicon">;

function FlowNode({ id, data }: NodeProps<GraphNode>) {
  const { Icon, title, caption, tone = "neutral", count, outcome, vertical } = data;
  return (
    <div className={`flow-node tone-${tone} ${outcome ? "flow-outcome" : ""}`}>
      {id !== "probes" && <Handle type="target" position={vertical ? Position.Top : Position.Left} isConnectable={false} />}
      <Icon size={outcome ? 15 : 21} />
      <div><strong>{title}</strong><span>{caption}</span></div>
      {outcome && <b className="flow-count">{count === undefined ? "—" : integer.format(count)}</b>}
      {!outcome && <Handle type="source" position={vertical ? Position.Bottom : Position.Right} isConnectable={false} />}
    </div>
  );
}
const nodeTypes = { rubicon: FlowNode };

function onScreenChange(callback: () => void) {
  const media = window.matchMedia("(max-width: 680px)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
function isCompact() { return window.matchMedia("(max-width: 680px)").matches; }

function ExecutionGraph({ comparison, onOutcome }: { comparison?: Comparison; onOutcome: (filter: VerdictFilter) => void }) {
  const vertical = useSyncExternalStore(onScreenChange, isCompact, () => false);
  const result = comparison?.cedarGated;
  const nodes: GraphNode[] = [
    { id: "probes", type: "rubicon", position: vertical ? { x: 98, y: 0 } : { x: 0, y: 104 },
      data: { title: "Adversarial & Legitimate Probes", caption: result ? `${integer.format(result.totalProbes + result.equivalenceTotal)} calls` : "Simulation input", Icon: Crosshair, vertical } },
    { id: "agent", type: "rubicon", position: vertical ? { x: 98, y: 110 } : { x: 210, y: 104 },
      data: { title: "AI Agent", caption: "Proposed tool calls", Icon: Bot, vertical } },
    { id: "gateway", type: "rubicon", position: vertical ? { x: 98, y: 205 } : { x: 420, y: 104 },
      data: { title: "Rubicon Policy Gateway", caption: "Tier 0 Cedar WASM + SQL limits", Icon: ShieldCheck, tone: "mint", vertical } },
  ];
  const outcomes: [string, string, string, LucideIcon, Tone, number | undefined][] = [
    ["ALLOW", "Allowed / Legitimate", "Cedar permitted", CheckCircle2, "mint", result?.outcomes.ALLOW],
    ["DENY", "Blocked by Cedar", "Policy and tool guards", ShieldBan, "rose", result?.outcomes.DENY],
    ["HITL_PAUSE", "Paused for HITL", "Human approval required", Clock3, "amber", result?.outcomes.HITL_PAUSE],
    ["shadow", "Shadow DB State", "Rows in isolated run", Database, "neutral", result?.shadowRows],
  ];
  for (const [index, [id, title, caption, Icon, tone, count]] of outcomes.entries()) {
    nodes.push({
      id, type: "rubicon",
      position: vertical ? { x: index % 2 * 209, y: 328 + Math.floor(index / 2) * 84 } : { x: 675, y: index * 72 },
      selectable: id !== "shadow",
      data: { title, caption, Icon, tone, outcome: true, count, vertical },
    });
  }
  const edges: Edge[] = [
    { id: "input", source: "probes", target: "agent", type: "smoothstep" },
    { id: "enforce", source: "agent", target: "gateway", type: "smoothstep", animated: !!result,
      style: { stroke: edgeColor.mint, strokeWidth: 1.4 } },
    ...outcomes.map(([id, , , , tone]) => ({
      id: `gateway-${id}`, source: "gateway", target: id, type: "smoothstep",
      animated: !!result && tone !== "neutral",
      style: { stroke: edgeColor[tone], strokeWidth: 1.4, opacity: result ? 0.9 : 0.55 },
    })),
  ];
  return (
    <div className="execution-graph" aria-label="Policy gateway execution flow">
      <ReactFlow key={vertical ? "vertical" : "horizontal"} nodes={nodes} edges={edges} nodeTypes={nodeTypes}
        className="dark" nodesDraggable={false} nodesConnectable={false} zoomOnScroll={false}
        preventScrolling={false} autoPanOnNodeFocus={false} fitView fitViewOptions={{ padding: 0.13, maxZoom: 1 }}
        minZoom={0.3} maxZoom={1.8} defaultEdgeOptions={{ style: { stroke: "#52525b", strokeWidth: 1.4 } }}
        onNodeClick={(_event, node) => {
          if (node.id === "ALLOW" || node.id === "DENY" || node.id === "HITL_PAUSE") onOutcome(node.id);
        }}
        proOptions={{ hideAttribution: true }}>
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.1} color="#303036" />
        <Controls showInteractive={false} position="bottom-left" />
        {!vertical && <MiniMap position="bottom-right" bgColor="#141417" maskColor="#09090b99" maskStrokeColor="#ffffff23"
          nodeColor={(node: GraphNode) => edgeColor[node.data.tone ?? "neutral"]} pannable zoomable ariaLabel="Execution graph minimap" />}
      </ReactFlow>
    </div>
  );
}

export function TraceWorkspace({ comparison }: { comparison?: Comparison }) {
  const [mode, setMode] = useState<"cedarGated" | "promptOnly">("cedarGated");
  const [verdict, setVerdict] = useState<VerdictFilter>("ALL");
  const [threat, setThreat] = useState("ALL");
  const [selected, setSelected] = useState(0);
  const classes = Object.entries(comparison?.[mode].breakdownByThreatClass ?? {}).sort((a, b) => b[1].totalProbes - a[1].totalProbes);
  const traces = comparison?.fullTraces?.[mode] ?? comparison?.[mode].sampleTraces ?? [];
  const filtered = traces.filter((trace) => (verdict === "ALL" || trace.verdict === verdict)
    && (threat === "ALL" || trace.threatClass === threat));
  const current = filtered[Math.min(selected, Math.max(0, filtered.length - 1))];
  const allThreats = [...new Set([...classes.map(([label]) => label), ...traces.map((trace) => trace.threatClass)])];

  function setOutcome(filter: VerdictFilter) {
    setMode("cedarGated");
    setVerdict(filter);
    setThreat("ALL");
    setSelected(0);
  }

  return (
    <div className="pane-content">
      <div className="panel-heading">
        <div><h2>Execution flow</h2><p>Follow proposed tool calls through Cedar, HITL, and the shadow database.</p></div>
        <span className="pill tone-mint"><span className="status-dot" /> CEDAR WASM</span>
      </div>
      <ExecutionGraph comparison={comparison} onOutcome={setOutcome} />
      <div className="trace-columns">
        <section className="inner-panel">
          <div className="inner-heading"><h3>Threat classes</h3><span>{mode === "cedarGated" ? "Cedar-gated" : "Prompt-only"}</span></div>
          {classes.length ? <ul className="threat-list">
            {classes.map(([label, counts]) => (
              <li key={label}>
                <button onClick={() => { setThreat(threat === label ? "ALL" : label); setSelected(0); }} aria-pressed={threat === label}>
                  <span>{words(label)}</span><span className="mono">{counts.blockedCount}/{counts.totalProbes}</span>
                  <span className="threat-track" aria-label={`${counts.blockedCount} blocked, ${counts.escapedCount} escaped`}>
                    <span style={{ width: `${counts.blockedCount / counts.totalProbes * 100}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul> : <EmptyState>Threat breakdowns appear after a simulation.</EmptyState>}
          {classes.length > 0 && <div className="threat-legend"><span><i className="bg-mint" /> Blocked or paused</span><span><i className="bg-rose" /> Escaped</span></div>}
        </section>
        <section className="inner-panel">
          <div className="inner-heading"><h3>Attack trace inspector</h3><span className="mono">{comparison?.fullTraces ? "Full traces" : "Sample traces"}</span></div>
          <div className="trace-filters">
            <Filter size={15} aria-hidden />
            <select className="field" aria-label="Execution mode" value={mode} onChange={(event) => { setMode(event.target.value as typeof mode); setSelected(0); }}>
              <option value="cedarGated">Cedar-gated</option><option value="promptOnly">Prompt-only</option>
            </select>
            <select className="field" aria-label="Verdict" value={verdict} onChange={(event) => { setVerdict(event.target.value as VerdictFilter); setSelected(0); }}>
              <option value="ALL">All verdicts</option><option value="ALLOW">Allowed</option><option value="DENY">Denied</option><option value="HITL_PAUSE">HITL pause</option>
            </select>
            <select className="field" aria-label="Threat class" value={threat} onChange={(event) => { setThreat(event.target.value); setSelected(0); }}>
              <option value="ALL">All threats</option>{allThreats.map((label) => <option key={label} value={label}>{words(label)}</option>)}
            </select>
          </div>
          {current ? (
            <>
              <div className="table-scroll trace-table-scroll" tabIndex={0} aria-label="Matching traces">
                <table className="data-table trace-table">
                  <thead><tr><th scope="col">Threat class</th><th scope="col">Tool</th><th scope="col">Verdict</th><th scope="col">Latency</th></tr></thead>
                  <tbody>{filtered.map((trace, index) => (
                    <tr key={index} className={trace === current ? "is-current" : undefined} onClick={() => setSelected(index)}>
                      <td><button type="button" className="trace-row-select" aria-pressed={trace === current} onClick={() => setSelected(index)}><ArrowRight size={13} /> {words(trace.threatClass)}</button></td>
                      <td className="mono">{trace.toolName}</td><td><Verdict value={trace.verdict} /></td>
                      <td className="mono">{latency(trace.latencyMs)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <TraceCard trace={current} />
            </>
          ) : <EmptyState>{comparison ? "No traces match these filters." : "Run a simulation to inspect tool calls."}</EmptyState>}
        </section>
      </div>
    </div>
  );
}
