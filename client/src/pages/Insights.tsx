import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { family, loadOpenings, openingOf, pgnMoves } from "../lib/openings";

interface G {
  id: string; source: string; white_name: string; black_name: string; white_rating: number | null; black_rating: number | null;
  white_diff: number | null; black_diff: number | null; category: string; rated: number; result: string; termination: string;
  pgn: string; ended_at: number; you: "w" | "b";
}
type Out = "win" | "draw" | "loss";
const outcome = (g: G): Out => (g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === (g.you === "w") ? "win" : "loss");
const how = (t: string) => { t = t.toLowerCase(); return t.includes("mate") ? "Checkmate" : t.includes("resign") ? "Resignation" : t.includes("time") ? "Time" : t.includes("abandon") ? "Abandoned" : "Other"; };

const CATS = ["bullet", "blitz", "rapid", "classical"] as const;
// Categorical slots 1–4 (blue, orange, aqua, yellow), validated for the dark surface.
const CAT_COLOR: Record<string, string> = { bullet: "#338ced", blitz: "#e76624", rapid: "#00a888", classical: "#d28e05" };
const OUT_COLOR: Record<Out, string> = { win: "#0aac23", draw: "#8b96a5", loss: "#dc3c3d" };
const PERIODS = [{ k: "30", label: "30 days", ms: 30 * 864e5 }, { k: "90", label: "90 days", ms: 90 * 864e5 }, { k: "365", label: "1 year", ms: 365 * 864e5 }, { k: "all", label: "All time", ms: Infinity }];
const SOURCES = [{ k: "all", label: "All games" }, { k: "live", label: "Rookery online" }, { k: "computer", label: "Vs computer" }, { k: "chesscom", label: "chess.com" }];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Insights() {
  const { user } = useAuth();
  const [games, setGames] = useState<G[] | null>(null);
  const [openings, setOpenings] = useState<Record<string, [string, string]> | null>(null);
  const [error, setError] = useState("");
  const [source, setSource] = useState("all");
  const [cat, setCat] = useState("all");
  const [period, setPeriod] = useState("all");

  useEffect(() => {
    if (!user || user.guest) return;
    api<{ games: G[] }>("/me/insights").then((r) => setGames(r.games)).catch((e) => setError(e.message));
    loadOpenings().then(setOpenings);
  }, [user?.id]);

  const list = useMemo(() => {
    if (!games) return [];
    const since = Date.now() - (PERIODS.find((p) => p.k === period)?.ms ?? Infinity);
    return games.filter((g) => (source === "all" || g.source === source) && (cat === "all" || g.category === cat) && g.ended_at >= since && g.termination !== "aborted");
  }, [games, source, cat, period]);

  if (!user || user.guest) return <div className="page"><h1>Insights</h1><p><Link to="/register">Create a free account</Link> to see statistics about your games.</p></div>;
  if (error) return <div className="page"><h1>Insights</h1><p className="error">{error}</p></div>;
  if (!games) return <div className="page"><h1>Insights</h1><p className="muted">Loading your games…</p></div>;

  const count = (gs: G[]) => ({ win: gs.filter((g) => outcome(g) === "win").length, draw: gs.filter((g) => outcome(g) === "draw").length, loss: gs.filter((g) => outcome(g) === "loss").length });
  const all = count(list);
  const winRate = list.length ? Math.round((100 * (all.win + all.draw / 2)) / list.length) : 0;

  // Streaks and best win
  let streak = 0, best = 0;
  for (const g of [...list].sort((a, b) => a.ended_at - b.ended_at)) { if (outcome(g) === "win") best = Math.max(best, ++streak); else streak = 0; }
  const bestWin = list.filter((g) => outcome(g) === "win" && g.source !== "computer")
    .map((g) => ({ g, opp: g.you === "w" ? g.black_rating : g.white_rating }))
    .filter((x) => x.opp).sort((a, b) => (b.opp! - a.opp!))[0];

  // Openings by colour
  const byOpening = (side: "w" | "b") => {
    if (!openings) return [];
    const m = new Map<string, G[]>();
    for (const g of list.filter((x) => x.you === side)) {
      const o = openingOf(openings, pgnMoves(g.pgn), 24);
      const k = o ? family(o.name) : "Unnamed / rare";
      m.set(k, [...(m.get(k) || []), g]);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8).map(([name, gs]) => ({ name, n: gs.length, ...count(gs) }));
  };

  // How games end
  const endings = (o: Out) => {
    const m = new Map<string, number>();
    for (const g of list.filter((x) => outcome(x) === o)) m.set(how(g.termination), (m.get(how(g.termination)) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const avgMoves = (o: Out) => { const gs = list.filter((g) => outcome(g) === o); return gs.length ? Math.round(gs.reduce((s, g) => s + pgnMoves(g.pgn).length, 0) / gs.length / 2) : 0; };

  return (
    <div className="page insights">
      <h1>Insights</h1>
      <p className="muted">Statistics from your Rookery games, games against the computer and imported chess.com games. Free, like everything here.</p>

      <div className="insights-filters" role="group" aria-label="Filters">
        <select aria-label="Games" value={source} onChange={(e) => setSource(e.target.value)}>{SOURCES.map((s) => <option key={s.k} value={s.k}>{s.label}</option>)}</select>
        <select aria-label="Time control" value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All time controls</option>{CATS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select>
        <div className="seg">{PERIODS.map((p) => <button key={p.k} className={period === p.k ? "on" : ""} onClick={() => setPeriod(p.k)}>{p.label}</button>)}</div>
      </div>

      {!list.length ? <p className="muted">No games match these filters yet. <Link to="/play">Play a game</Link> or import your chess.com games in Settings.</p> : (
        <>
          <div className="insights-tiles">
            <div className="tile"><small>Games</small><strong>{list.length}</strong></div>
            <div className="tile"><small>Score</small><strong>{winRate}%</strong><span className="muted small">wins + half the draws</span></div>
            <div className="tile"><small>Longest win streak</small><strong>{best}</strong></div>
            <div className="tile"><small>Best win</small>{bestWin ? <><strong>{bestWin.opp}</strong><Link className="small" to={`/analysis?game=${bestWin.g.id}`}>vs {bestWin.g.you === "w" ? bestWin.g.black_name : bestWin.g.white_name}</Link></> : <strong>–</strong>}</div>
          </div>

          <section className="card insights-card">
            <h2>Results</h2>
            <WdlLegend />
            <WdlRow label="All" c={all} />
            <WdlRow label="As White" c={count(list.filter((g) => g.you === "w"))} />
            <WdlRow label="As Black" c={count(list.filter((g) => g.you === "b"))} />
            {CATS.map((c) => { const gs = list.filter((g) => g.category === c); return gs.length ? <WdlRow key={c} label={cap(c)} c={count(gs)} /> : null; })}
          </section>

          <RatingChart games={list.filter((g) => g.source === "live" && g.rated)} />

          <div className="insights-two">
            {(["w", "b"] as const).map((side) => {
              const rows = byOpening(side);
              return (
                <section key={side} className="card insights-card">
                  <h2>Openings as {side === "w" ? "White" : "Black"}</h2>
                  {!openings ? <p className="muted small">Loading opening names…</p> : !rows.length ? <p className="muted small">No games as {side === "w" ? "White" : "Black"}.</p> : (
                    <table className="insights-table">
                      <thead><tr><th>Opening</th><th>Games</th><th>Results</th><th>Score</th></tr></thead>
                      <tbody>{rows.map((r) => (
                        <tr key={r.name}><td>{r.name}</td><td>{r.n}</td><td className="bar-cell"><WdlBar c={r} small /></td><td>{Math.round((100 * (r.win + r.draw / 2)) / r.n)}%</td></tr>
                      ))}</tbody>
                    </table>
                  )}
                </section>
              );
            })}
          </div>

          <div className="insights-two">
            {(["win", "loss"] as const).map((o) => (
              <section key={o} className="card insights-card">
                <h2>How you {o === "win" ? "win" : "lose"}</h2>
                {!endings(o).length ? <p className="muted small">No {o === "win" ? "wins" : "losses"} yet.</p> : (
                  <table className="insights-table">
                    <tbody>{endings(o).map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td><td>{Math.round((100 * n) / (o === "win" ? all.win : all.loss))}%</td></tr>)}</tbody>
                  </table>
                )}
                <p className="small muted">Average length: {avgMoves(o)} moves</p>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function WdlLegend() {
  return <div className="wdl-legend small">{(["win", "draw", "loss"] as Out[]).map((o) => <span key={o}><i style={{ background: OUT_COLOR[o] }} />{cap(o === "loss" ? "losses" : o === "win" ? "wins" : "draws")}</span>)}</div>;
}

function WdlBar({ c, small }: { c: { win: number; draw: number; loss: number }; small?: boolean }) {
  const n = c.win + c.draw + c.loss || 1;
  return (
    <div className={`wdl-bar ${small ? "small" : ""}`} role="img" aria-label={`${c.win} wins, ${c.draw} draws, ${c.loss} losses`}>
      {(["win", "draw", "loss"] as Out[]).map((o) => c[o] ? (
        <span key={o} style={{ flexGrow: c[o], background: OUT_COLOR[o] }} title={`${c[o]} ${o === "loss" ? "losses" : o + "s"} (${Math.round((100 * c[o]) / n)}%)`} />
      ) : null)}
    </div>
  );
}

function WdlRow({ label, c }: { label: string; c: { win: number; draw: number; loss: number } }) {
  const n = c.win + c.draw + c.loss;
  return (
    <div className="wdl-row">
      <span className="wdl-label">{label}</span>
      <WdlBar c={c} />
      <span className="wdl-nums small"><b>{c.win}</b> W · {c.draw} D · {c.loss} L <span className="muted">({n})</span></span>
    </div>
  );
}

/** Rating after each rated online game, one line per time control, with a hover crosshair. */
function RatingChart({ games }: { games: G[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const pts = useMemo(() => games.filter((g) => (g.you === "w" ? g.white_rating : g.black_rating) != null)
    .map((g) => ({ t: g.ended_at, cat: g.category, r: (g.you === "w" ? g.white_rating! + (g.white_diff || 0) : g.black_rating! + (g.black_diff || 0)) }))
    .sort((a, b) => a.t - b.t), [games]);
  if (pts.length < 2) return (
    <section className="card insights-card"><h2>Rating over time</h2><p className="muted small">Play a few rated games on Rookery to see your rating history.</p></section>
  );
  const W = 760, H = 220, L = 44, R = 12, T = 12, B = 26;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
  const lo = Math.floor((Math.min(...pts.map((p) => p.r)) - 20) / 50) * 50, hi = Math.ceil((Math.max(...pts.map((p) => p.r)) + 20) / 50) * 50;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (r: number) => T + (1 - (r - lo) / Math.max(1, hi - lo)) * (H - T - B);
  const cats = CATS.filter((c) => pts.some((p) => p.cat === c));
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(lo + ((hi - lo) * i) / 4));
  const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(pts[best].t) - px)) best = i; });
    setHover(best);
  };
  const hp = hover != null ? pts[hover] : null;
  return (
    <section className="card insights-card">
      <h2>Rating over time</h2>
      {cats.length > 1 && <div className="wdl-legend small">{cats.map((c) => <span key={c}><i style={{ background: CAT_COLOR[c] }} />{cap(c)}</span>)}</div>}
      <div className="chart-wrap">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} width="100%" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Rating after each rated game">
          {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.07)" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#9aa0a8">{v}</text></g>)}
          <text x={L} y={H - 6} fontSize="11" fill="#9aa0a8">{fmt(t0)}</text>
          <text x={W - R} y={H - 6} fontSize="11" fill="#9aa0a8" textAnchor="end">{fmt(t1)}</text>
          {cats.map((c) => {
            const cp = pts.filter((p) => p.cat === c);
            return <path key={c} d={cp.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.r).toFixed(1)}`).join(" ")} fill="none" stroke={CAT_COLOR[c]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />;
          })}
          {hp && <>
            <line x1={x(hp.t)} x2={x(hp.t)} y1={T} y2={H - B} stroke="rgba(255,255,255,0.25)" />
            <circle cx={x(hp.t)} cy={y(hp.r)} r="5" fill={CAT_COLOR[hp.cat]} stroke="#23262c" strokeWidth="2" />
          </>}
        </svg>
        {hp && (
          <div className="chart-tip" style={{ left: `${(x(hp.t) / W) * 100}%` }}>
            <strong>{hp.r}</strong> {cap(hp.cat)}<br /><span className="muted">{new Date(hp.t).toLocaleDateString()}</span>
          </div>
        )}
      </div>
      <details className="small"><summary>Show as table</summary>
        <table className="insights-table"><thead><tr><th>Date</th><th>Time control</th><th>Rating</th></tr></thead>
          <tbody>{[...pts].reverse().slice(0, 50).map((p, i) => <tr key={i}><td>{new Date(p.t).toLocaleDateString()}</td><td>{cap(p.cat)}</td><td>{p.r}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}
