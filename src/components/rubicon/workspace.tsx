"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { Activity } from "lucide-react";
import { Feedback } from "./elements";
import { BlueprintPicker } from "./summary";
import { selectBlueprint, useBlueprintId, useShell } from "./shell";
import { messageFrom, requestJson, type Blueprint } from "./types";

export function useBlueprints() {
  const { identity } = useShell();
  const token = identity.session?.access_token;
  const requested = useBlueprintId();
  const [items, setItems] = useState<Blueprint[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!identity.ready) return;
    const abort = new AbortController();
    void requestJson<{ blueprints: Blueprint[] }>("/api/blueprints", { token, signal: abort.signal })
      .then(({ blueprints }) => {
        if (abort.signal.aborted) return;
        setItems(blueprints);
        setError("");
        setLoaded(true);
      }).catch((failure) => {
        if (abort.signal.aborted) return;
        setError(messageFrom(failure));
        setLoaded(true);
      });
    return () => abort.abort();
  }, [identity.ready, token, revision]);
  const active = items.find((item) => item.id === requested)
    ?? items.find((item) => item.is_public_demo && item.category === "ECOMMERCE") ?? items[0];
  return { items, active, loaded, error, refresh };
}

export function WorkspaceFrame({ title, description, children, model }: {
  title: string; description: string; children: ReactNode; model: ReturnType<typeof useBlueprints>;
}) {
  const { active, items, loaded, error, refresh } = model;
  useEffect(() => { if (active) selectBlueprint(active.id); }, [active]);
  return <main id="main-content" tabIndex={-1} className="frame workspace-page">
    <header className="workspace-heading"><div><h1>{title}</h1><p>{description}</p></div>
      <span className={'pill ' + (items.length ? "tone-mint" : "")}><Activity size={14} />
        {items.length ? "Sandbox ready" : loaded ? "Sandbox unavailable" : "Connecting"}
      </span>
    </header>
    <BlueprintPicker blueprints={items} selected={active?.id} onSelect={selectBlueprint} loading={!loaded} />
    {error && <Feedback onRetry={refresh}>{error}</Feedback>}
    {children}
  </main>;
}

// Remount private request state whenever the account changes.
export function AccountWorkspace({ children }: { children: ReactNode }) {
  const { identity } = useShell();
  return <Fragment key={identity.session?.user.id ?? "guest"}>{children}</Fragment>;
}
