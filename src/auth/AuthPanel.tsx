import { useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "./AuthProvider";

export function AuthPanel() {
  const { user, loading, configured, signIn, register, signInWithGoogle, signOutUser } = useAuth();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      if (mode === "signin") await signIn(email, password);
      else await register(email, password);
      setMessage("You're signed in.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <span className="auth-status">Checking account…</span>;
  if (user) {
    return <div className="auth-actions">
      <span className="auth-status">{user.displayName || user.email}</span>
      <button type="button" className="auth-button" onClick={() => void signOutUser()}>Sign out</button>
    </div>;
  }

  return <details className="auth-menu">
    <summary className="auth-button">Sign in</summary>
    <div className="auth-popover">
      <h3>{mode === "signin" ? "Welcome back" : "Create your account"}</h3>
      {!configured && <p className="auth-message">Firebase is not configured yet. Add your project values to the Cloudflare environment before enabling sign-in.</p>}
      <form onSubmit={submit}>
        <label>Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="auth-submit" disabled={busy || !configured}>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
      </form>
      <button className="auth-google" type="button" disabled={!configured || busy} onClick={() => { setMessage(""); void signInWithGoogle().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Google sign-in failed.")); }}>Continue with Google</button>
      <button className="auth-switch" type="button" onClick={() => setMode(mode === "signin" ? "register" : "signin")}>
        {mode === "signin" ? "New here? Create an account" : "Already registered? Sign in"}
      </button>
      {message && <p className="auth-message" role="status">{message}</p>}
    </div>
  </details>;
}
