"use client";

import { Layers3, Play, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Feedback, Pending, Provenance } from "./elements";
import { WorkspaceLink, useShell } from "./shell";
import { Scoreboard } from "./summary";
import { TraceWorkspace } from "./traces";
import { messageFrom, requestJson, type Blueprint, type Comparison } from "./types";
import { useBlueprints, WorkspaceFrame } from "./workspace";

function Simulation({ blueprint }: { blueprint?: Blueprint }) {
  const { fuzz, collect, identity } = useShell();
  const [result, setResult] = useState<Comparison>();
  const [busy, setBusy] = useState<"fuzz" | "redteam">();
  const [error, setError] = useState("");
  const [depth, setDepth] = useState<"QUICK" | "STANDARD">("QUICK");
  const manual = useRef(false);
  useEffect(() => {
    if (!blueprint?.policy_bundle || manual.current) return;
    let active = true;
    void fuzz(blueprint).then((response) => {
      if (active && !manual.current) { setResult(response); setError(""); }
    }).catch((failure) => { if (active && !manual.current) setError(messageFrom(failure)); });
    return () => { active = false; };
  }, [blueprint, fuzz]);

  async function execute(kind: "fuzz" | "redteam") {
    if (!blueprint || busy) return;
    manual.current = true;
    setBusy(kind);
    setError("");
    try {
      const response = kind === "fuzz" ? await fuzz(blueprint, true)
        : await requestJson<Comparison>("/api/simulations/redteam", {
          token: identity.session?.access_token, body: { blueprintId: blueprint.id, depth },
        });
      if (kind === "redteam") collect(response.telemetry, response);
      setResult(response);
    } catch (failure) { setError(messageFrom(failure)); }
    finally { setBusy(undefined); }
  }
  const pending = busy ?? (blueprint?.policy_bundle && !result && !error ? "fuzz" : undefined);
  const disabled = !blueprint?.policy_bundle || !!pending;
  return <>
    <div className="simulation-actions"><div className="simulation-buttons">
      <button className="button primary" disabled={disabled} onClick={() => void execute("fuzz")}>
        {pending === "fuzz" ? <Pending>Running crash-test</Pending> : <><Play size={16}/> Run 1,200+ Probe Crash-Test ($0)</>}
      </button>
      <button className="button secondary" disabled={disabled} onClick={() => void execute("redteam")}>
        {pending === "redteam" ? <Pending>Running adaptive red-team</Pending> : <><Sparkles size={16}/> Run Adaptive Red-Team (Amazon Ergo)</>}
      </button>
      <div className="segmented" role="group" aria-label="Adaptive red-team depth">{(["QUICK","STANDARD"] as const).map((value) =>
        <button key={value} aria-pressed={depth === value} onClick={() => setDepth(value)}>{value} ({value === "QUICK" ? 8 : 16})</button>
      )}</div>
    </div>{result && <Provenance source={result.source} />}</div>
    {error && <Feedback onRetry={() => void execute("fuzz")}>{error}</Feedback>}
    {blueprint && !blueprint.policy_bundle && <div className="notice"><Layers3 size={16}/>Compile a policy to test this blueprint. <WorkspaceLink href="/compiler">Open compiler</WorkspaceLink></div>}
    <Scoreboard comparison={result} running={!!pending}/>
    <section className="workspace"><TraceWorkspace key={result?.cedarGated.runId ?? "empty"} comparison={result}/></section>
  </>;
}

export function SimulatorPage() {
  const model = useBlueprints();
  return <WorkspaceFrame title="Crash-test simulator" description="Measure the blast radius of tool calls with and without Cedar enforcement." model={model}>
    <Simulation key={model.active?.id} blueprint={model.active}/>
  </WorkspaceFrame>;
}
