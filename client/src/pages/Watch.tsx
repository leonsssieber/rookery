import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { tcLabel } from "../lib/chess";

export default function Watch() {
  const [games, setGames] = useState<any[] | null>(null);
  useEffect(() => {
    const load = () => api("/games/live").then((r) => setGames(r.games)).catch(() => setGames([]));
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="page narrow">
      <h1>Watch live games</h1>
      {games === null ? <p className="muted">Loading…</p> : games.length === 0 ? <p className="muted">No games running right now. <Link to="/play">Start one</Link>.</p> : (
        <table className="table">
          <thead><tr><th>White</th><th>Black</th><th>Time</th><th /></tr></thead>
          <tbody>
            {games.map((g) => (
              <tr key={g.id}><td>{g.white} <span className="muted">{g.whiteRating}</span></td><td>{g.black} <span className="muted">{g.blackRating}</span></td><td>{tcLabel(g.tc)}</td><td><Link to={`/game/${g.id}`}>Watch</Link></td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
