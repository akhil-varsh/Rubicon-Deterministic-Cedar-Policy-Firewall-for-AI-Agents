"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, UserRound } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { AccountDialog, useAccount } from "./account";
import { Emblem } from "./brand";
import { messageFrom, requestJson, usd, type AuthSettings, type Blueprint, type BrowserSession, type Budget, type Comparison, type Telemetry } from "./types";

const routes = [
  ["/", "Overview"], ["/simulator", "Simulator"], ["/playground", "Playground"],
  ["/compiler", "Compiler"], ["/governance", "Governance & FinOps"],
] as const;

const blueprintKey = "rubicon.blueprint";
const blueprintEvent = "rubicon-blueprint-change";

function readSelection() {
  const urlId = new URLSearchParams(window.location.search).get("blueprint");
  if (urlId) return urlId;
  try { return localStorage.getItem(blueprintKey); } catch { return null; }
}

function watchSelection(notify: () => void) {
  const events = ["storage", "popstate", blueprintEvent];
  events.forEach((event) => window.addEventListener(event, notify));
  return () => events.forEach((event) => window.removeEventListener(event, notify));
}

export function selectBlueprint(id: string) {
  const url = new URL(window.location.href);
  if (url.searchParams.get("blueprint") !== id) {
    url.searchParams.set("blueprint", id);
    window.history.replaceState(null, "", url);
  }
  try { localStorage.setItem(blueprintKey, id); } catch { /* The URL also carries the selection. */ }
  window.dispatchEvent(new Event(blueprintEvent));
}

const serverSelection = () => null;
export function useBlueprintId() {
  return useSyncExternalStore(watchSelection, readSelection, serverSelection);
}

export function WorkspaceLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const id = useBlueprintId();
  return <Link href={id && href !== "/" ? href + "?blueprint=" + encodeURIComponent(id) : href} {...props} />;
}

type Identity = { session: BrowserSession; ready: boolean };
type ReviewRun = { runId: string; guestReviewToken?: string };
const IdentityContext = createContext<(state: Identity) => void>(() => {});
const ShellContext = createContext<{
  identity: Identity; budget?: Budget; budgetError: string; refreshBudget: () => Promise<void>;
  telemetry: Telemetry[]; collect: (report?: Telemetry, run?: Comparison) => void;
  fuzz: (blueprint: Blueprint, fresh?: boolean) => Promise<Comparison>;
  reviewRun: (id?: string) => ReviewRun | undefined;
} | null>(null);

export function useShell() {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("A Rubicon workspace requires the app shell.");
  return shell;
}

export function ShellAccount({ settings }: { settings: AuthSettings | null }) {
  const { client, session, ready } = useAccount(settings);
  const publish = useContext(IdentityContext);
  const [open, setOpen] = useState(false);
  useEffect(() => { publish({ session, ready }); }, [session, ready, publish]);
  return <>
    <button className="button ghost account-button" onClick={() => setOpen(true)}><UserRound size={15} />{session ? "Account" : "Sign In"}</button>
    {open && <AccountDialog client={client} session={session} close={() => setOpen(false)} />}
  </>;
}

export function Shell({ account, children }: { account: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  const [identity, setIdentity] = useState<Identity>({ session: null, ready: false });
  const [budget, setBudget] = useState<Budget>();
  const [budgetError, setBudgetError] = useState("");
  const [reports, setReports] = useState<Record<string, Telemetry[]>>({});
  const [runs, setRuns] = useState<Record<string, ReviewRun>>({});
  const owner = identity.session?.user.id ?? "guest";
  const budgetRequest = useRef(0);
  const refreshBudget = useCallback((signal?: AbortSignal) => {
    const request = ++budgetRequest.current;
    return requestJson<Budget>("/api/telemetry/budget", { signal }).then((next) => {
      if (!signal?.aborted && request === budgetRequest.current) { setBudget(next); setBudgetError(""); }
    }).catch((error) => {
      if (!signal?.aborted && request === budgetRequest.current) setBudgetError(messageFrom(error));
    });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void refreshBudget(controller.signal);
    const timer = window.setInterval(() => void refreshBudget(controller.signal), 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [refreshBudget]);

  const collect = useCallback((report?: Telemetry, run?: Comparison) => {
    if (report) setReports((all) => ({ ...all, [owner]: [...(all[owner] ?? []), report] }));
    if (run) {
      const key = "rubicon.review." + owner + "." + run.blueprintId;
      const handle = { runId: run.cedarGated.runId, guestReviewToken: run.guestReviewToken };
      setRuns((previous) => ({ ...previous, [key]: handle }));
      try { sessionStorage.setItem(key, JSON.stringify(handle)); } catch { /* In-memory access survives navigation. */ }
    }
    void refreshBudget();
  }, [owner, refreshBudget]);

  // Share an automatic proof run with the simulator, including in-flight navigation.
  const fuzzCache = useRef(new Map<string, { pending: boolean; result: Promise<Comparison> }>());
  const token = identity.session?.access_token;
  const fuzz = useCallback((blueprint: Blueprint, fresh = false) => {
    const key = [owner, blueprint.id, blueprint.policy_bundle?.version].join("/");
    const cached = fuzzCache.current.get(key);
    if (cached && (!fresh || cached.pending)) return cached.result;
    const result = requestJson<Comparison>("/api/simulations/fuzz", { token, body: { blueprintId: blueprint.id } })
      .then((comparison) => {
        collect(comparison.telemetry, comparison);
        fuzzCache.current.set(key, { pending: false, result });
        return comparison;
      }).catch((error) => {
        fuzzCache.current.delete(key);
        throw error;
      });
    fuzzCache.current.set(key, { pending: true, result });
    return result;
  }, [token, collect, owner]);

  function reviewRun(id?: string): ReviewRun | undefined {
    if (!id || !identity.ready) return;
    const key = "rubicon.review." + owner + "." + id;
    if (runs[key]) return runs[key];
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      if (typeof saved?.runId === "string") return saved;
    } catch { /* No review handle in this tab. */ }
  }

  return <IdentityContext.Provider value={setIdentity}>
    <ShellContext.Provider value={{ identity, budget, budgetError, refreshBudget, telemetry: reports[owner] ?? [], collect, fuzz, reviewRun }}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header"><div className="frame navbar">
        <Link href="/" aria-label="Rubicon overview" className="brand"><Emblem /><span>RUBICON</span></Link>
        <nav className="nav-links" aria-label="Main navigation">{routes.map(([path, label]) =>
          <WorkspaceLink key={path} href={path} aria-current={pathname === path ? "page" : undefined}>{label}</WorkspaceLink>
        )}</nav>
        <div className="nav-actions"><WorkspaceLink href="/governance" className="budget-chip" title={budgetError || "Postgres daily budget"}>
          <Activity size={14} /><span>{budgetError ? "Budget offline" : budget ? usd(budget.dailyUsedUsd) + " / " + usd(budget.dailyCapUsd) + " day" : "Budget —"}</span>
        </WorkspaceLink>{account}</div>
      </div></header>
      {children}
      <footer className="site-footer"><div className="frame footer-content">
        <Link href="/" className="brand" aria-label="Rubicon overview"><Emblem size={20} /> RUBICON</Link>
        <div className="footer-stack"><span>AWS Amplify Gen 3</span><span>Amazon Bedrock</span><span>Cedar WASM</span></div>
      </div></footer>
    </ShellContext.Provider>
  </IdentityContext.Provider>;
}
