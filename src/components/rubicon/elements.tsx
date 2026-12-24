import { CircleAlert, CircleCheck, Clock3, Database, LoaderCircle, Radio, ShieldBan } from "lucide-react";
import type { ReactNode } from "react";
import { words, type Source } from "./types";

export function Pending({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2" role="status"><LoaderCircle size={15} className="animate-spin" />{children}</span>;
}

export function Feedback({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="notice" role="alert">
      <CircleAlert size={17} />
      <span>{children}</span>
      {onRetry && <button className="text-button" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Provenance({ source }: { source?: Source }) {
  const Icon = source === "LIVE_BEDROCK" ? Radio : source === "CACHE_HIT" ? Database : Clock3;
  if (!source) return <span className="pill tone-mint"><span className="status-dot" /> TIER 0 · LOCAL</span>;
  return <span className={`pill ${source === "LIVE_BEDROCK" ? "tone-mint" : source === "CACHE_HIT" ? "tone-blue" : "tone-amber"}`}><Icon size={13} /> {source}</span>;
}

export function Verdict({ value }: { value: string }) {
  const positive = value === "ALLOW" || value === "APPROVED";
  const paused = value === "HITL_PAUSE" || value === "PENDING";
  const Icon = positive ? CircleCheck : paused ? Clock3 : ShieldBan;
  return <span className={`pill ${positive ? "tone-mint" : paused ? "tone-amber" : "tone-rose"}`}><Icon size={13} /> {words(value)}</span>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

export function JsonBlock({ value }: { value: unknown }) {
  return <pre className="code-block"><code>{JSON.stringify(value, null, 2) ?? "—"}</code></pre>;
}
