import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { WEB_URL } from "../lib/api";
import { useAuth } from "../lib/auth";
import { categoryLabel, tcLabel } from "../lib/chess";
import { emitAck, getSocket } from "../lib/socket";

export const QUICK_TCS = [
  { initial: 60, increment: 0 }, { initial: 120, increment: 1 }, { initial: 180, increment: 0 },
  { initial: 180, increment: 2 }, { initial: 300, increment: 0 }, { initial: 300, increment: 3 },
  { initial: 600, increment: 0 }, { initial: 600, increment: 5 }, { initial: 900, increment: 10 },
  { initial: 1800, increment: 0 }, { initial: 1800, increment: 20 },
];

export default function PlayOnline() {
  const { user, ensureIdentity } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const registered = !!user && !user.guest;
  const [rated, setRated] = useState(true);
  const [seeking, setSeeking] = useState<{ initial: number; increment: number } | null>(null);
  const [since, setSince] = useState(0);
  const [stats, setStats] = useState<{ online: number; playing: number; seeking: number } | null>(null);
  const [error, setError] = useState("");

  // friend challenge
  const [cTc, setCTc] = useState("600+0");
  const [cColor, setCColor] = useState<"random" | "w" | "b">("random");
  const [cRated, setCRated] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);

  // The game server only accepts a session, so open a guest one right away: otherwise the lobby
  // would say "Connecting…" until the first click.
  useEffect(() => {
    if (!user) ensureIdentity().catch(() => setError("Couldn't reach the game server. Check your connection and reload."));
  }, [user, ensureIdentity]);

  useEffect(() => {
    if (!user) return;
    const s = getSocket();
    const onStats = (st: any) => setStats(st);
    s.on("lobby:stats", onStats);
    return () => {
      s.off("lobby:stats", onStats);
      s.emit("seek:cancel");
    };
  }, [user?.id]);

  useEffect(() => {
    if (!seeking) return;
    const t = setInterval(() => setSince((x) => x + 1), 1000);
    // The server forgets seeks when the connection drops: seek again after a reconnect.
    const s = getSocket();
    const reseek = () => s.emit("seek:start", { tc: seeking, rated: rated && registered });
    s.on("connect", reseek);
    return () => { clearInterval(t); s.off("connect", reseek); };
  }, [seeking]);

  const seek = async (tc: { initial: number; increment: number }) => {
    setError("");
    if (seeking && seeking.initial === tc.initial && seeking.increment === tc.increment) return cancel();
    await ensureIdentity();
    const r = await emitAck("seek:start", { tc, rated: rated && registered }).catch((e) => ({ error: e.message }));
    if (r.error) return setError(r.error);
    setSince(0);
    setSeeking(tc);
  };
  // Quick-game tiles on the home page link here with ?seek=initial+increment
  useEffect(() => {
    const q = params.get("seek");
    if (!q) return;
    const [i, inc] = q.split(/[+ ]/).map(Number);
    if (Number.isFinite(i) && Number.isFinite(inc)) void seek({ initial: i, increment: inc });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cancel = () => { getSocket().emit("seek:cancel"); setSeeking(null); };

  const createChallenge = async () => {
    setError("");
    await ensureIdentity();
    const [i, inc] = cTc.split("+").map(Number);
    const r = await emitAck("challenge:create", { tc: { initial: i, increment: inc }, color: cColor, rated: cRated && registered }).catch((e) => ({ error: e.message }));
    if (r.error) return setError(r.error);
    setChallengeId(r.id);
  };
  const challengeUrl = challengeId ? `${WEB_URL}/challenge/${challengeId}` : "";

  useEffect(() => () => { if (challengeId) getSocket().emit("challenge:cancel", { id: challengeId }); }, [challengeId]);
  void nav;

  return (
    <div className="page">
      <h1>Play online</h1>
      <p className="muted">
        {stats ? `${stats.online} connected now, ${stats.playing} playing, ${stats.seeking} looking for a game.` : "Connecting…"}
        {!registered && <> You're playing as a guest: games are casual. <Link to="/register">Sign up</Link> to get a rating.</>}
      </p>

      {registered && (
        <div className="row gap">
          <label className="check">
            <input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} /> Rated
          </label>
        </div>
      )}

      <div className="tc-grid">
        {QUICK_TCS.map((tc) => {
          const active = seeking?.initial === tc.initial && seeking?.increment === tc.increment;
          return (
            <button key={`${tc.initial}+${tc.increment}`} className={`tc-tile ${active ? "seeking" : ""}`} onClick={() => seek(tc)}>
              <strong>{tcLabel(tc)}</strong>
              <span>{active ? `Searching… ${since}s · tap to cancel` : categoryLabel(tc.initial, tc.increment)}</span>
            </button>
          );
        })}
      </div>
      {error && <p className="error">{error}</p>}

      <section className="card">
        <h2>Play a friend</h2>
        <p className="muted small">Create a link and send it to anyone. The game starts as soon as they open it.</p>
        {!challengeId ? (
          <div className="form-inline">
            <label>Time
              <select value={cTc} onChange={(e) => setCTc(e.target.value)}>
                {QUICK_TCS.map((tc) => <option key={`${tc.initial}+${tc.increment}`} value={`${tc.initial}+${tc.increment}`}>{tcLabel(tc)} ({categoryLabel(tc.initial, tc.increment)})</option>)}
              </select>
            </label>
            <label>Your colour
              <select value={cColor} onChange={(e) => setCColor(e.target.value as any)}>
                <option value="random">Random</option><option value="w">White</option><option value="b">Black</option>
              </select>
            </label>
            {registered && <label className="check"><input type="checkbox" checked={cRated} onChange={(e) => setCRated(e.target.checked)} /> Rated</label>}
            <button className="btn btn-primary" onClick={createChallenge}>Create link</button>
          </div>
        ) : (
          <div className="stack">
            <input readOnly value={challengeUrl} onFocus={(e) => e.target.select()} aria-label="Challenge link" />
            <div className="row gap">
              <button className="btn" onClick={() => navigator.clipboard?.writeText(challengeUrl)}>Copy link</button>
              {navigator.share && <button className="btn" onClick={() => navigator.share({ title: "Play chess with me on Rookery", url: challengeUrl })}>Share…</button>}
              <button className="btn btn-ghost" onClick={() => { getSocket().emit("challenge:cancel", { id: challengeId }); setChallengeId(null); }}>Cancel</button>
            </div>
            <p className="muted small">Waiting for your friend to open the link. Keep this page open.</p>
          </div>
        )}
      </section>
    </div>
  );
}
