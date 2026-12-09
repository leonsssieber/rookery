import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";

const CATS = ["bullet", "blitz", "rapid", "classical", "puzzle"];

export default function Leaderboard() {
  const [cat, setCat] = useState("blitz");
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { setRows(null); api(`/leaderboard?category=${cat}`).then((r) => setRows(r.players)).catch(() => setRows([])); }, [cat]);
  return (
    <div className="page narrow">
      <h1>Rankings</h1>
      <div className="mode-tabs">
        {CATS.map((c) => <button key={c} className={cat === c ? "active" : ""} onClick={() => setCat(c)}>{c[0].toUpperCase() + c.slice(1)}</button>)}
      </div>
      <p className="small muted">Players with at least 5 rated games and a settled (non-provisional) rating.</p>
      {rows === null ? <p className="muted">Loading…</p> : rows.length === 0 ? <p className="muted">Nobody qualifies yet. Play some rated games!</p> : (
        <table className="table">
          <thead><tr><th>#</th><th>Player</th><th>Rating</th><th>Games</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.username}><td>{i + 1}</td><td><Link to={`/@/${r.username}`}>{r.username}</Link> {r.country && <span className="muted small">{r.country}</span>}</td><td>{Math.round(r.rating)}</td><td>{r.games}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
