"use client";

import { Compiler, Playground } from "./policy-tools";
import { FinOps, Reviews } from "./governance";
import { useBlueprintId, useShell } from "./shell";
import { useBlueprints, WorkspaceFrame } from "./workspace";

export function PolicyStudio({ mode }: { mode: "compiler" | "playground" }) {
  const model = useBlueprints();
  const { identity, collect } = useShell();
  const blueprint = model.active;
  const token = identity.session?.access_token;
  const compiler = mode === "compiler";
  return <WorkspaceFrame title={compiler ? "Policy compiler" : "Break It Yourself"}
    description={compiler ? "Compile safety invariants with Amazon Ergo. Verify the policy and export it with your gateway." : "Give your shadow agent a prompt. Inspect the tool calls and compare what each policy allows."} model={model}>
    <section className="workspace">{compiler
      ? <Compiler key={blueprint?.id} blueprint={blueprint} token={token} onCompleted={(result) => {
        collect(result.telemetry);
        if (result.version) model.refresh();
      }}/>
      : <Playground key={blueprint?.id} blueprint={blueprint} token={token} onCompleted={(result) => collect(result.telemetry, result)}/>}</section>
  </WorkspaceFrame>;
}

export function GovernancePage() {
  const model = useBlueprints();
  const requested = useBlueprintId();
  const { identity, reviewRun, budget, budgetError, refreshBudget, telemetry } = useShell();
  const run = reviewRun(model.active?.id ?? requested ?? undefined);
  return <WorkspaceFrame title="Governance & FinOps" description="Review paused actions, inspect the decision ledger, and track Bedrock spending." model={model}>
    <section className="workspace"><Reviews key={run?.runId ?? "session"} run={run} token={identity.session?.access_token}/></section>
    <section className="workspace"><FinOps budget={budget} error={budgetError} refresh={refreshBudget} telemetry={telemetry}/></section>
  </WorkspaceFrame>;
}
