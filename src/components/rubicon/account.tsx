"use client";

import { createAuthClient } from "@aws-amplifygen3/auth-js/react";
import { LogOut, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Feedback, Pending } from "./elements";
import { Emblem } from "./brand";
import { messageFrom, type AuthSettings, type BrowserSession } from "./types";

function createAccount(settings: AuthSettings) {
  return createAuthClient({
    baseURL: settings.baseURL,
    headers: { apikey: settings.publishableKey },
    authMode: "token",
    sessionStore: "sessionStorage",
    fetchOnInit: false,
  });
}

type Account = ReturnType<typeof createAccount>;

export function useAccount(settings: AuthSettings | null) {
  const [client] = useState(() => settings ? createAccount(settings) : null);
  const [session, setSession] = useState<BrowserSession>(null);
  const [ready, setReady] = useState(!settings);

  useEffect(() => {
    if (!client) return;
    let active = true;
    function read() {
      void client!.getSession().then(({ data }) => {
        if (active) setSession(data.session);
      }).catch(() => undefined).finally(() => {
        if (active) setReady(true);
      });
    }
    read();
    const unsubscribe = client.$store.subscribe((state) => {
      if (active) setSession(state.data?.session ?? null);
    });
    const timer = window.setInterval(read, 240_000);
    return () => { active = false; unsubscribe(); clearInterval(timer); };
  }, [client]);

  return { client, session, ready };
}

export function AccountDialog({ client, session, close }: {
  client: Account | null; session: BrowserSession; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await client.signIn.email({ email: String(form.get("email")), password: String(form.get("password")) });
      if (result.error) throw result.error;
      if (!result.data?.session) {
        setError("This account requires an additional sign-in step. Use the Amplify sign-in page.");
        return;
      }
      close();
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!client || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await client.signOut();
      if (result.error) throw result.error;
      close();
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby="account-title" onClose={close}>
      <div className="flex items-start justify-between gap-4">
        <Emblem />
        <button className="icon-button" aria-label="Close dialog" onClick={close}><X size={20} /></button>
      </div>
      <h2 id="account-title">{session ? "Your account" : "Sign in to Rubicon"}</h2>
      {session ? (
        <div className="form-stack">
          <p className="muted break-all">{session.user.email}</p>
          <button className="button secondary" onClick={() => void signOut()} disabled={busy}><LogOut size={16} /> Sign out</button>
        </div>
      ) : client ? (
        <form className="form-stack" onSubmit={signIn}>
          <p className="muted">Sign in to save verified policy versions to blueprints you own.</p>
          <label>Email<input className="field" name="email" type="email" autoComplete="username" required /></label>
          <label>Password<input className="field" name="password" type="password" autoComplete="current-password" required /></label>
          <button className="button primary" disabled={busy}>{busy ? <Pending>Signing in</Pending> : "Sign in"}</button>
        </form>
      ) : <p className="muted">Amplify sign-in is unavailable in this environment.</p>}
      {error && <Feedback>{error}</Feedback>}
      {!session && <button type="button" className="button ghost continue-guest" onClick={close}>Continue as guest</button>}
    </dialog>
  );
}
