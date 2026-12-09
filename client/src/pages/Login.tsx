import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";

export default function Login({ mode }: { mode: "login" | "register" }) {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isReg = mode === "register";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (isReg && password !== password2) return setError("The passwords don't match");
    if (isReg && !agree) return setError("Please accept the terms and privacy policy");
    setBusy(true);
    try {
      if (isReg) await register(username.trim(), password);
      else await login(username.trim(), password);
      nav(params.get("next") || "/");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <h1>{isReg ? "Create your account" : "Log in"}</h1>
      {isReg && <p className="muted">Free, no email needed. You get a rating for bullet, blitz, rapid, classical and puzzles.</p>}
      <form className="form card" onSubmit={submit}>
        <label>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} maxLength={20} autoCapitalize="none" spellCheck={false} />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={isReg ? "new-password" : "current-password"} required minLength={isReg ? 8 : 1} />
        </label>
        {isReg && (
          <>
            <label>
              Repeat password
              <input type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" required />
            </label>
            <p className="small muted">We don't ask for an email address, so we can't reset a forgotten password. Use a password manager.</p>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I accept the <Link to="/terms" target="_blank">terms</Link> and the <Link to="/privacy" target="_blank">privacy policy</Link>, and I'm at least 13 years old.</span>
            </label>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "One moment…" : isReg ? "Create account" : "Log in"}</button>
      </form>
      <p className="muted">
        {isReg ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New here? <Link to="/register">Create a free account</Link></>}
      </p>
    </div>
  );
}
