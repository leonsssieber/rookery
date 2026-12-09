import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

const CATS = ["bullet", "blitz", "rapid", "classical", "puzzle"] as const;

function RatingChart({ points }: { points: { rating: number; ended_at: number }[] }) {
  if (points.length < 2) return <p className="muted small">Play a few rated games to see a rating chart.</p>;
  const w = 600, h = 140, pad = 24;
  const rs = points.map((p) => Number(p.rating));
  const min = Math.min(...rs) - 20, max = Math.max(...rs) + 20;
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2);
  const y = (r: number) => h - pad - ((r - min) / (max - min || 1)) * (h - pad * 2);
  const d = rs.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="chart" role="img" aria-label={`Rating from ${rs[0]} to ${rs[rs.length - 1]}`}>
      <line x1={pad} x2={w - pad} y1={y(max - 20)} y2={y(max - 20)} className="grid" />
      <line x1={pad} x2={w - pad} y1={y(min + 20)} y2={y(min + 20)} className="grid" />
      <text x={2} y={y(max - 20) + 4} className="axis">{Math.round(max - 20)}</text>
      <text x={2} y={y(min + 20) + 4} className="axis">{Math.round(min + 20)}</text>
      <path d={d} className="line" />
    </svg>
  );
}

function ReportUser({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState("");
  if (done) return <p className="small muted">{done}</p>;
  if (!open) return <button className="btn btn-sm btn-ghost" onClick={() => setOpen(true)}>Report or block</button>;
  return (
    <div className="stack small" style={{ minWidth: 240 }}>
      <textarea placeholder="What's wrong? (offensive name or bio, cheating, …)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
      <div className="row gap">
        <button className="btn btn-sm" disabled={!reason} onClick={() => api("/report", { body: { username, reason } }).then(() => setDone("Thanks, we received your report.")).catch((e) => setDone(e.message))}>Send report</button>
        <button className="btn btn-sm" onClick={() => api("/block", { body: { username } }).then(() => setDone(`${username} is blocked.`)).catch((e) => setDone(e.message))}>Block</button>
      </div>
    </div>
  );
}

export default function Profile() {
  const { name } = useParams();
  const { user } = useAuth();
  const [p, setP] = useState<any>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState<"live" | "computer" | "chesscom">("live");
  const [games, setGames] = useState<any[]>([]);
  const [hist, setHist] = useState<any[]>([]);
  const [chartCat, setChartCat] = useState("blitz");

  useEffect(() => {
    setP(null); setError("");
    api(`/users/${name}`).then(setP).catch((e) => setError(e.message));
    api(`/users/${name}/rating-history`).then((r) => setHist(r.points)).catch(() => undefined);
  }, [name]);
  useEffect(() => { api(`/users/${name}/games?source=${source}`).then((r) => setGames(r.games)).catch(() => setGames([])); }, [name, source]);

  const points = useMemo(() => hist.filter((h) => h.category === chartCat), [hist, chartCat]);
  if (error) return <div className="page"><p className="error">{error}</p></div>;
  if (!p) return <div className="page"><p className="muted">Loading…</p></div>;
  const isMe = user?.username.toLowerCase() === p.username.toLowerCase();
  const cc = p.chesscom;

  return (
    <div className="page">
      <div className="profile-head">
        <div>
          <h1>{p.username} {p.country && <span className="muted small">{p.country}</span>}</h1>
          <p className="muted small">Member since {new Date(p.createdAt).toLocaleDateString()} · {p.stats.total} games: {p.stats.wins} won, {p.stats.draws} drawn, {p.stats.losses} lost</p>
          {p.bio && <p>{p.bio}</p>}
        </div>
        {isMe ? <Link className="btn" to="/settings">Edit profile</Link> : user && !user.guest && <ReportUser username={p.username} />}
      </div>

      <div className="rating-strip">
        {CATS.map((c) => (
          <button key={c} className={`rating-chip ${chartCat === c ? "active" : ""}`} onClick={() => setChartCat(c)}>
            <span>{c[0].toUpperCase() + c.slice(1)}</span>
            <strong>{p.ratings[c].rating}{p.ratings[c].provisional ? "?" : ""}</strong>
            <span className="small muted">{p.ratings[c].games} {c === "puzzle" ? "puzzles" : "games"}</span>
          </button>
        ))}
      </div>
      <section className="card">
        <h2>{chartCat[0].toUpperCase() + chartCat.slice(1)} rating</h2>
        <RatingChart points={points} />
        <p className="small muted">A "?" means the rating is still provisional (few games played).</p>
      </section>

      {cc?.data && (
        <section className="card">
          <h2>chess.com <span className={`tag ${cc.verified ? "ok" : ""}`}>{cc.verified ? "verified" : "not verified"}</span></h2>
          <p className="small">
            <a href={cc.data.url} target="_blank" rel="noreferrer">{cc.username} on chess.com</a>
            {cc.data.title && <> · {cc.data.title}</>}
            {cc.importedAt && <span className="muted"> · imported {new Date(cc.importedAt).toLocaleDateString()}</span>}
          </p>
          <div className="rating-strip">
            {Object.entries(cc.data.ratings || {}).map(([k, v]: any) => (
              <div key={k} className="rating-chip static"><span>{k}</span><strong>{v.rating}</strong>{v.best && <span className="small muted">best {v.best}</span>}</div>
            ))}
          </div>
          {!cc.verified && <p className="small muted">This link hasn't been verified, so these numbers are the chess.com player's, not necessarily this user's.</p>}
        </section>
      )}

      <section>
        <div className="row between wrap">
          <h2>Games</h2>
          <div className="mode-tabs">
            <button className={source === "live" ? "active" : ""} onClick={() => setSource("live")}>Online</button>
            <button className={source === "computer" ? "active" : ""} onClick={() => setSource("computer")}>Vs computer</button>
            {cc && <button className={source === "chesscom" ? "active" : ""} onClick={() => setSource("chesscom")}>Imported</button>}
          </div>
        </div>
        {games.length === 0 ? <p className="muted">No games yet.</p> : (
          <table className="table">
            <thead><tr><th>Players</th><th>Result</th><th>Time</th><th>Date</th><th /></tr></thead>
            <tbody>
              {games.map((g) => (
                <tr key={g.id}>
                  <td>{g.white_name} {g.white_rating && <span className="muted">({g.white_rating})</span>} – {g.black_name} {g.black_rating && <span className="muted">({g.black_rating})</span>}</td>
                  <td>{g.result} {g.termination && <span className="muted small">{g.termination}</span>}</td>
                  <td>{g.category}{g.rated ? "" : " · casual"}</td>
                  <td>{new Date(Number(g.ended_at)).toLocaleDateString()}</td>
                  <td><Link to={`/analysis?game=${g.id}`}>Analyse</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
