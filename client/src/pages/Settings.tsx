import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, API_URL, getToken } from "../lib/api";
import { useAuth } from "../lib/auth";
import { BoardLook } from "../components/BoardLook";

export default function Settings() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [me, setMe] = useState<any>(null);
  const [msg, setMsg] = useState<Record<string, string>>({});
  const say = (k: string, v: string) => setMsg((m) => ({ ...m, [k]: v }));

  const load = () => api("/me").then(setMe).catch(() => undefined);
  useEffect(() => { if (user && !user.guest) load(); }, [user]);

  // profile
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  useEffect(() => { if (me) { setBio(me.bio); setCountry(me.country); } }, [me?.id]);

  // chess.com
  const [ccName, setCcName] = useState("");
  const [months, setMonths] = useState(3);
  const [busy, setBusy] = useState("");

  // password / delete
  const [cur, setCur] = useState(""); const [nw, setNw] = useState("");
  const [delPw, setDelPw] = useState("");
  const [sound, setSound] = useState(localStorage.getItem("rookery.sound") !== "off");

  if (!user || user.guest) return <div className="page narrow"><h1>Settings</h1><BoardLook /><p><Link to="/login?next=/settings">Log in</Link> to change your account settings.</p></div>;
  if (!me) return <div className="page"><p className="muted">Loading…</p></div>;

  const cc = me.chesscom;
  const run = async (key: string, fn: () => Promise<any>, ok: string | ((r: any) => string)) => {
    setBusy(key); say(key, "");
    try { const r = await fn(); say(key, typeof ok === "string" ? ok : ok(r)); await load(); } catch (e: any) { say(key, e.message); }
    setBusy("");
  };

  const exportData = async () => {
    const r = await fetch(`${API_URL}/api/me/export`, { headers: { Authorization: `Bearer ${getToken()}` } });
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${user.username}-rookery-data.json`;
    a.click();
  };

  return (
    <div className="page narrow">
      <h1>Settings</h1>

      <section className="card stack">
        <h2>Profile</h2>
        <label>About you<textarea rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
        <label>Country code (2 letters, optional)<input value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} style={{ width: "5em" }} /></label>
        <button className="btn" onClick={() => run("profile", () => api("/me", { method: "PATCH", body: { bio, country } }), "Saved.")}>Save profile</button>
        {msg.profile && <p className="small">{msg.profile}</p>}
      </section>

      <section className="card stack" id="chesscom">
        <h2>Import from chess.com</h2>
        <p className="small muted">We read your public chess.com profile, ratings and games through chess.com's public data API. Nothing is written to your chess.com account, and we never ask for your chess.com password.</p>
        {!cc ? (
          <div className="form-inline">
            <label>chess.com username<input value={ccName} onChange={(e) => setCcName(e.target.value)} autoCapitalize="none" spellCheck={false} /></label>
            <button className="btn btn-primary" disabled={!ccName || busy === "link"} onClick={() => run("link", () => api("/import/chesscom/link", { body: { username: ccName } }), "Linked. Now import your data, and verify if you want your ratings carried over.")}>Link</button>
          </div>
        ) : (
          <>
            <p>Linked to <strong>{cc.username}</strong> {cc.verified ? <span className="tag ok">verified</span> : <span className="tag">not verified</span>}</p>
            <div className="form-inline">
              <label>Games from the last
                <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                  {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""}</option>)}
                </select>
              </label>
              <button className="btn btn-primary" disabled={busy === "import"} onClick={() => run("import", () => api("/import/chesscom/import", { body: { months } }), (r) => `Imported ratings and ${r.imported} new games.`)}>{busy === "import" ? "Importing…" : cc.importedAt ? "Import again" : "Import ratings and games"}</button>
            </div>
            {msg.import && <p className="small">{msg.import}</p>}

            {!cc.verified ? (
              <div className="stack">
                <h3>Verify it's your account</h3>
                <ol className="small">
                  <li>Open your chess.com profile settings.</li>
                  <li>Put <code>{me.chesscomCode}</code> into the <em>Location</em> field and save.</li>
                  <li>Come back and press Verify. You can remove the code afterwards.</li>
                </ol>
                <button className="btn" disabled={busy === "verify"} onClick={() => run("verify", () => api("/import/chesscom/verify", { method: "POST" }), "Verified.")}>Verify</button>
                {msg.verify && <p className="small">{msg.verify}</p>}
              </div>
            ) : (
              <div className="stack">
                <p className="small">Start your ratings here from your chess.com ratings. This only applies to categories where you haven't played rated games on Rookery yet, and the ratings start as provisional.</p>
                <button className="btn" disabled={busy === "seed" || !cc.importedAt} onClick={() => run("seed", () => api("/import/chesscom/seed-ratings", { method: "POST" }), (r) => (r.seeded.length ? `Ratings set for: ${r.seeded.join(", ")}.` : "Nothing to set: you already have rated games in every category, or no chess.com rating exists."))}>Use my chess.com ratings</button>
                {msg.seed && <p className="small">{msg.seed}</p>}
              </div>
            )}
            <button className="linklike small" onClick={() => confirm("Unlink chess.com and delete the imported games?") && run("unlink", () => api("/import/chesscom", { method: "DELETE" }), "Unlinked.")}>Unlink and delete imported games</button>
          </>
        )}
        {msg.link && <p className="small">{msg.link}</p>}
      </section>

      <BoardLook />

      <section className="card stack">
        <h2>Sound</h2>
        <label className="check"><input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); localStorage.setItem("rookery.sound", e.target.checked ? "on" : "off"); }} /> Move sounds</label>
      </section>

      <section className="card stack">
        <h2>Password</h2>
        <label>Current password<input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></label>
        <label>New password (8+ characters)<input type="password" value={nw} onChange={(e) => setNw(e.target.value)} autoComplete="new-password" /></label>
        <button className="btn" onClick={() => run("pw", () => api("/me/password", { body: { currentPassword: cur, newPassword: nw } }), "Password changed.")}>Change password</button>
        {msg.pw && <p className="small">{msg.pw}</p>}
      </section>

      <section className="card stack">
        <h2>Your data</h2>
        <p className="small muted">Download everything we store about you as a JSON file.</p>
        <button className="btn" onClick={exportData}>Download my data</button>
      </section>

      <section className="card stack danger">
        <h2>Delete account</h2>
        <p className="small">This deletes your account, ratings, puzzle history and imported games right away. Games you played against other people stay in their history with your name replaced by "[deleted]". This can't be undone.</p>
        <label>Password<input type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} autoComplete="current-password" /></label>
        <button className="btn btn-danger" disabled={!delPw} onClick={async () => {
          if (!confirm("Delete your account for good?")) return;
          try { await api("/me", { method: "DELETE", body: { password: delPw } }); logout(); nav("/"); } catch (e: any) { say("del", e.message); }
        }}>Delete my account</button>
        {msg.del && <p className="error small">{msg.del}</p>}
      </section>
    </div>
  );
}
