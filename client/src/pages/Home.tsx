import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Board } from "../components/Board";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { categoryLabel, tcLabel } from "../lib/chess";
import { dailyPuzzle, loadIndex, type Puzzle } from "../lib/puzzles";

const HOME_TCS = [{ initial: 60, increment: 0 }, { initial: 180, increment: 2 }, { initial: 300, increment: 0 }, { initial: 600, increment: 0 }, { initial: 900, increment: 10 }, { initial: 1800, increment: 0 }];
const CAT_ICON: Record<string, string> = { Bullet: "bolt", Blitz: "bolt", Rapid: "timer", Classical: "timer" };
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function Home() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [me, setMe] = useState<any>(null);
  const [daily, setDaily] = useState<Puzzle | null>(null);
  const [puzzleCount, setPuzzleCount] = useState(0);

  useEffect(() => {
    if (user && !user.guest) api("/me").then(setMe).catch(() => undefined);
    dailyPuzzle().then(setDaily).catch(() => undefined);
    loadIndex().then((i) => setPuzzleCount(i.total)).catch(() => undefined);
  }, [user]);

  const count = puzzleCount ? puzzleCount.toLocaleString() : "140,000+";

  return (
    <div className="page home">
      <section className="home-top">
        <div className="home-board">
          <Board fen={START} orientation="white" turnColor="white" />
        </div>
        <div className="home-play">
          <h1>{user && !user.guest ? `Welcome back, ${user.username}` : "Chess, with nothing locked behind a paywall"}</h1>
          <p className="lead">Rated games, {count} puzzles, eleven computer levels and Stockfish analysis. All free, and the code is open source.</p>
          <Link className="btn-big btn-primary" to="/play">
            <Icon name="play" size={34} />
            <span><strong>Play online</strong><small>Rated games against people near your rating</small></span>
          </Link>
          <Link className="btn-big" to="/computer">
            <Icon name="bot" size={34} />
            <span><strong>Play the computer</strong><small>Stockfish at 11 levels, from about 400 to full strength</small></span>
          </Link>
          <Link className="btn-big" to="/puzzles">
            <Icon name="puzzle" size={34} />
            <span><strong>Solve puzzles</strong><small>{count} puzzles rated 400 to 2900</small></span>
          </Link>
          {me && (
            <div className="rating-strip">
              {(["bullet", "blitz", "rapid", "classical", "puzzle"] as const).map((c) => (
                <Link key={c} to={c === "puzzle" ? "/puzzles" : "/play"} className="rating-chip">
                  <span>{c[0].toUpperCase() + c.slice(1)}</span>
                  <strong>{me.ratings[c].rating}{me.ratings[c].provisional ? "?" : ""}</strong>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section>
        <h2>Quick game</h2>
        <div className="tc-grid">
          {HOME_TCS.map((tc) => {
            const cat = categoryLabel(tc.initial, tc.increment);
            return (
              <button key={`${tc.initial}+${tc.increment}`} className="tc-tile" onClick={() => nav(`/play?seek=${tc.initial}+${tc.increment}`)}>
                <strong>{tcLabel(tc)}</strong>
                <span><Icon name={CAT_ICON[cat]} size={14} /> {cat}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="home-grid">
        <section className="card feature">
          <h2><Icon name="puzzle" /> Today's puzzle</h2>
          {daily ? <p>Rated {daily.rating}. {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}.</p> : <p className="muted">Loading…</p>}
          <Link className="btn" to="/puzzles">Solve today's puzzle</Link>
        </section>
        <section className="card feature">
          <h2><Icon name="import" /> Coming from chess.com?</h2>
          <p>Link your chess.com username to bring over your ratings and recent games. Once you verify the account, your rating here starts from your chess.com rating.</p>
          <Link className="btn" to={user && !user.guest ? "/settings#chesscom" : "/register"}>{user && !user.guest ? "Import my profile" : "Create an account first"}</Link>
        </section>
        <section className="card feature">
          <h2><Icon name="analysis" /> Review a game</h2>
          <p>Paste a PGN and Stockfish marks every inaccuracy, mistake and blunder, with an accuracy score for both sides.</p>
          <Link className="btn" to="/analysis">Open the analysis board</Link>
        </section>
      </div>
    </div>
  );
}
