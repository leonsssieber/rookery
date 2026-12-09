import { Chess } from "chess.js";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { loadOpenings, openingOfFens } from "../lib/openings";
import { Board } from "../components/Board";
import { NavButtons } from "../components/MoveList";
import { api } from "../lib/api";
import { dests, isPromotion, sideOf } from "../lib/chess";
import { Engine, evalToBar, formatEval, type EngineLine } from "../lib/engine";
import { badgeSvg, CLASS_COLOR, CLASS_LABEL, CLASS_PHRASE, CLASS_ORDER, classify, moveAccuracy, squareBadge, winPct, type MoveClass, type ReviewedMove } from "../lib/review";
import { playMoveSound } from "../lib/sound";

const Badge = ({ cls, size = 16 }: { cls: MoveClass; size?: number }) => <span className="cls-badge" title={CLASS_LABEL[cls]} dangerouslySetInnerHTML={{ __html: badgeSvg(cls, size) }} />;

/** White's winning chance over the game; click to jump to a move. */
function EvalGraph({ evals, review, ply, setPly }: { evals: number[]; review: Review; ply: number; setPly: (n: number) => void }) {
  const w = 600, h = 96, n = evals.length;
  if (n < 2) return null;
  const x = (i: number) => (i / (n - 1)) * w;
  const y = (cp: number) => h - (winPct(Math.max(-1500, Math.min(1500, cp))) / 100) * h;
  const line = evals.map((e, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(e).toFixed(1)}`).join(" ");
  const onClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    setPly(Math.max(0, Math.min(n - 1, Math.round(((ev.clientX - r.left) / r.width) * (n - 1)))));
  };
  return (
    <svg className="eval-graph" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" onClick={onClick} role="img" aria-label="Evaluation over the game">
      <path d={`${line} L${w},${h} L0,${h} Z`} className="eg-white" />
      <line x1={0} x2={w} y1={h / 2} y2={h / 2} className="eg-mid" />
      {ply > 0 && <line x1={x(ply)} x2={x(ply)} y1={0} y2={h} className="eg-now" />}
      {review.map((r, i) => (r.cls === "blunder" || r.cls === "mistake" || r.cls === "inaccuracy") && (
        <circle key={i} cx={x(i + 1)} cy={y(evals[i + 1])} r={r.cls === "inaccuracy" ? 3.2 : 4.2} fill={CLASS_COLOR[r.cls]} className="eg-dot" />
      ))}
    </svg>
  );
}

interface Line { startFen: string; uci: string[]; headers: Record<string, string> }

function parseInput(text: string): Line | string {
  const t = text.trim();
  if (!t) return "Paste a PGN or FEN first";
  // FEN?
  if (/^[rnbqkpRNBQKP1-8/]+ [wb] /.test(t)) {
    try { new Chess(t); return { startFen: t, uci: [], headers: {} }; } catch { return "That FEN is not valid"; }
  }
  const c = new Chess();
  try {
    c.loadPgn(t);
  } catch {
    return "Couldn't read that PGN";
  }
  // chess.js fills missing tags with "?" – drop those so we don't show "? vs ?"
  const headers = Object.fromEntries(Object.entries(c.getHeaders() as Record<string, string>).filter(([, v]) => v && v !== "?" && v !== "????.??.??")) as Record<string, string>;
  const startFen = headers.FEN || new Chess().fen();
  return { startFen, uci: c.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || "")), headers };
}

type Review = ReviewedMove[];
// Deep enough to see short combinations; about 0.3–1 s per position in the browser.
const REVIEW_DEPTH = 16;
const toCp = (l?: Pick<EngineLine, "cp" | "mate">) => (!l ? 0 : l.mate !== null ? (l.mate > 0 ? 10000 : -10000) : l.cp ?? 0);

export default function Analysis() {
  const [params] = useSearchParams();
  const [line, setLine] = useState<Line>({ startFen: new Chess().fen(), uci: [], headers: {} });
  const [ply, setPly] = useState(0);
  const [flip, setFlip] = useState(false);
  const [engineOn, setEngineOn] = useState(true);
  const [lines, setLines] = useState<EngineLine[]>([]);
  const [depth, setDepth] = useState(0);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [evals, setEvals] = useState<number[]>([]);
  const [reviewProgress, setReviewProgress] = useState<number | null>(null);
  const engine = useRef<Engine | null>(null);
  const reviewEngine = useRef<Engine | null>(null);

  useEffect(() => {
    engine.current = new Engine();
    return () => { engine.current?.destroy(); reviewEngine.current?.destroy(); };
  }, []);

  // Load from URL
  useEffect(() => {
    const gameId = params.get("game");
    const pgn = params.get("pgn");
    const fen = params.get("fen");
    const moves = params.get("moves");
    if (gameId) {
      api(`/games/${gameId}`).then((r) => {
        if (r.game?.pgn) {
          const l = parseInput(r.game.pgn);
          if (typeof l !== "string") { setLine(l); setPly(l.uci.length); setFlip(false); }
        }
      }).catch((e) => setError(e.message));
    } else if (pgn) {
      const l = parseInput(pgn);
      if (typeof l !== "string") { setLine(l); setPly(l.uci.length); }
    } else if (fen) {
      setLine({ startFen: fen, uci: moves ? moves.split(",") : [], headers: {} });
      setPly(moves ? moves.split(",").length : 0);
    }
  }, [params]);

  const positions = useMemo(() => {
    const c = new Chess(line.startFen);
    const fens = [c.fen()];
    const san: string[] = [];
    for (const u of line.uci) {
      try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); san.push(m.san); fens.push(c.fen()); } catch { break; }
    }
    return { fens, san };
  }, [line]);

  const fen = positions.fens[Math.min(ply, positions.fens.length - 1)];
  const [openings, setOpenings] = useState<Record<string, [string, string]> | null>(null);
  useEffect(() => { void loadOpenings().then(setOpenings); }, []);
  const opening = openings ? openingOfFens(openings, positions.fens.slice(0, ply + 1)) : null;
  const chess = useMemo(() => new Chess(fen), [fen]);
  const legal = useMemo(() => dests(chess), [chess]);

  // Live engine analysis of the shown position
  useEffect(() => {
    if (!engineOn || !engine.current) { setLines([]); return; }
    const e = engine.current;
    setLines([]); setDepth(0);
    if (chess.isGameOver()) return;
    e.stop();
    let alive = true;
    const t = setTimeout(() => {
      e.analyse(fen, { multipv: 3, depth: 22 }, (ls, d) => { if (alive) { setLines(ls); setDepth(d); } });
    }, 120);
    return () => { alive = false; clearTimeout(t); e.stop(); };
  }, [fen, engineOn]);

  const onMove = (uci: string) => {
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return; }
    playMoveSound(m.san);
    const newUci = [...line.uci.slice(0, ply), uci];
    // Moving the same move as the main line just steps forward
    if (line.uci[ply] === uci) { setPly(ply + 1); return; }
    setLine({ ...line, uci: newUci });
    setReview(null); setEvals([]);
    setPly(ply + 1);
  };

  const pvSan = (pv: string[]) => {
    const c = new Chess(fen);
    const out: string[] = [];
    for (const u of pv.slice(0, 8)) {
      try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
    }
    return out.join(" ");
  };

  const best = lines[0];
  const shapes: DrawShape[] = best?.pv[0] ? [{ orig: best.pv[0].slice(0, 2) as Key, dest: best.pv[0].slice(2, 4) as Key, brush: "blue" }] : [];
  // Review: a badge on the square the move went to, and a green arrow for the better move after a mistake.
  const cur = review && ply > 0 ? review[ply - 1] : null;
  const reviewShapes: DrawShape[] = [];
  if (cur) {
    reviewShapes.push({ orig: line.uci[ply - 1].slice(2, 4) as Key, customSvg: { html: squareBadge(cur.cls) } });
    if ((cur.cls === "inaccuracy" || cur.cls === "mistake" || cur.cls === "blunder") && cur.bestUci)
      reviewShapes.push({ orig: cur.bestUci.slice(0, 2) as Key, dest: cur.bestUci.slice(2, 4) as Key, brush: "yellow" });
  }

  const runReview = async () => {
    if (!positions.san.length) return;
    reviewEngine.current?.destroy();
    const e = new Engine();
    reviewEngine.current = e;
    const ev: number[] = [];
    const bestMoves: (string | null)[] = [];
    setReviewProgress(0);
    for (let i = 0; i < positions.fens.length; i++) {
      const c = new Chess(positions.fens[i]);
      if (c.isCheckmate()) { ev.push(c.turn() === "w" ? -10000 : 10000); bestMoves.push(null); }
      else if (c.isGameOver()) { ev.push(0); bestMoves.push(null); }
      else {
        const r = await e.analyse(positions.fens[i], { multipv: 1, depth: REVIEW_DEPTH }, () => undefined);
        ev.push(toCp(r[0]));
        bestMoves.push(r[0]?.pv[0] ?? null);
      }
      setReviewProgress(Math.round(((i + 1) / positions.fens.length) * 100));
    }
    const res: Review = [];
    for (let i = 0; i < positions.san.length; i++) {
      const c = new Chess(positions.fens[i]);
      const whiteMoved = c.turn() === "w";
      const before = whiteMoved ? winPct(ev[i]) : 100 - winPct(ev[i]);
      const after = whiteMoved ? winPct(ev[i + 1]) : 100 - winPct(ev[i + 1]);
      const loss = Math.max(0, before - after);
      const bestUci = bestMoves[i];
      let bestSan: string | null = null;
      if (bestUci) { try { bestSan = c.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] }).san; } catch { /* */ } }
      const forced = new Chess(positions.fens[i]).moves().length === 1;
      res.push({ cls: classify(loss, bestUci === line.uci[i], forced), loss, bestUci, bestSan, evalAfter: ev[i + 1] });
    }
    setEvals(ev);
    setReview(res);
    setReviewProgress(null);
    e.destroy();
    reviewEngine.current = null;
  };
  // Opened from a game-over card: start the review as soon as the game is loaded
  const autoReview = useRef(params.get("review") === "1");
  useEffect(() => {
    if (autoReview.current && positions.san.length) { autoReview.current = false; void runReview(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions.san.length]);

  const startWhite = new Chess(line.startFen).turn() === "w";
  /** Moves of one side: 0 = White, 1 = Black. */
  const sideMoves = (color: 0 | 1) => (review || []).filter((_, i) => (i + (startWhite ? 0 : 1)) % 2 === color);
  const accuracy = (color: 0 | 1) => {
    const own = sideMoves(color);
    if (!own.length) return null;
    return (own.reduce((s, r) => s + moveAccuracy(r.loss), 0) / own.length).toFixed(1);
  };

  const pgnText = () => {
    const c = new Chess(line.startFen);
    for (const u of line.uci) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    for (const [k, v] of Object.entries(line.headers)) c.setHeader(k, v);
    return c.pgn();
  };

  const orientation = flip ? "black" : "white";
  const bar = evalToBar(best);
  const startNo = Number(line.startFen.split(" ")[5] || 1);
  const blackFirst = line.startFen.split(" ")[1] === "b";

  return (
    <div className="game-layout">
      <div className="board-col with-eval">
        {line.headers.White && <div className="player-bar"><div className="pname">{flip ? line.headers.White : line.headers.Black} <span className="muted">{flip ? line.headers.WhiteElo : line.headers.BlackElo}</span></div></div>}
        <div className="eval-board">
          {engineOn && (
            <div className={`evalbar ${flip ? "flipped" : ""}`} aria-label={`Evaluation ${formatEval(best)}`}>
              <div className="evalbar-white" style={{ height: `${bar * 100}%` }} />
              <span>{formatEval(best)}</span>
            </div>
          )}
          <Board fen={fen} orientation={orientation} turnColor={sideOf(chess.turn())} movableColor="both" dests={legal}
            lastMove={ply > 0 ? [line.uci[ply - 1].slice(0, 2), line.uci[ply - 1].slice(2, 4)] : undefined}
            check={chess.inCheck()} shapes={[...(engineOn && !cur ? shapes : []), ...reviewShapes]} end={chess.isCheckmate() ? { winner: chess.turn() === "w" ? "b" : "w", termination: "checkmate" } : null} onMove={onMove} isPromotion={(f, t) => isPromotion(chess, f, t)} />
        </div>
        {line.headers.White && <div className="player-bar"><div className="pname">{flip ? line.headers.Black : line.headers.White} <span className="muted">{flip ? line.headers.BlackElo : line.headers.WhiteElo}</span></div></div>}
      </div>

      <aside className="side-panel card">
        <div className="row between">
          <label className="check"><input type="checkbox" checked={engineOn} onChange={(e) => setEngineOn(e.target.checked)} /> Stockfish 19 {engineOn && depth ? <span className="muted small">depth {depth}</span> : null}</label>
          <button className="btn btn-sm btn-ghost" onClick={() => setFlip((f) => !f)}>Flip</button>
        </div>
        {engineOn && (
          <div className="pv-lines">
            {chess.isGameOver() ? <p className="muted small">Game over in this position.</p> :
              lines.length ? lines.map((l) => (
                <div key={l.multipv} className="pv"><strong>{formatEval(l)}</strong> <span>{pvSan(l.pv)}</span></div>
              )) : <p className="muted small">Thinking…</p>}
          </div>
        )}

        {line.headers.White && <p className="small"><strong>{line.headers.White}</strong> vs <strong>{line.headers.Black}</strong> {line.headers.Result} {line.headers.Date && <span className="muted">· {line.headers.Date}</span>}</p>}

        {opening && <p className="small opening-name"><span className="muted">{opening.eco}</span> {opening.name}</p>}
        <div className="movelist">
          {positions.san.length === 0 && <p className="muted small">Make moves on the board, or paste a game below.</p>}
          {positions.san.map((s, i) => {
            const moveNo = startNo + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
            const isWhite = (i + (blackFirst ? 1 : 0)) % 2 === 0;
            const cls = review?.[i]?.cls;
            return (
              <span key={i} className="mv-inline">
                {(isWhite || i === 0) && <span className="mv-no">{moveNo}.{!isWhite && ".."}</span>}
                <button className={`mv ${ply === i + 1 ? "active" : ""} ${cls ? `cls-${cls}` : ""}`} onClick={() => setPly(i + 1)} title={cls ? CLASS_LABEL[cls] : undefined}>
                  {cls && cls !== "good" && cls !== "excellent" && cls !== "forced" && <Badge cls={cls} size={14} />}{s}
                </button>
              </span>
            );
          })}
        </div>
        <NavButtons ply={ply} max={positions.san.length} setPly={setPly} />

        <div className="stack">
          {reviewProgress !== null ? (
            <div className="review-progress"><span>Reviewing the game… {reviewProgress}%</span><i style={{ width: `${reviewProgress}%` }} /></div>
          ) : !review && (
            <button className="btn btn-primary" onClick={runReview} disabled={!positions.san.length}>Game review</button>
          )}
          {review && (
            <div className="review">
              <EvalGraph evals={evals} review={review} ply={ply} setPly={setPly} />
              {cur ? (
                <div className={`coach cls-bg-${cur.cls}`}>
                  <Badge cls={cur.cls} size={22} />
                  <div>
                    <strong>{positions.san[ply - 1]} {CLASS_PHRASE[cur.cls]}</strong>
                    <span className="small muted"> {formatEval({ cp: Math.abs(cur.evalAfter) >= 10000 ? null : cur.evalAfter, mate: Math.abs(cur.evalAfter) >= 10000 ? (cur.evalAfter > 0 ? 1 : -1) : null })}</span>
                    {(cur.cls === "inaccuracy" || cur.cls === "mistake" || cur.cls === "blunder") && cur.bestSan && <p className="small">Best was <strong>{cur.bestSan}</strong> (green arrow).</p>}
                  </div>
                </div>
              ) : <p className="small muted">Step through the moves to see each one explained.</p>}
              <table className="review-table">
                <thead><tr><th /><th>{line.headers.White || "White"}</th><th>{line.headers.Black || "Black"}</th></tr></thead>
                <tbody>
                  <tr className="acc"><td>Accuracy</td><td><strong>{accuracy(0) ?? "–"}</strong></td><td><strong>{accuracy(1) ?? "–"}</strong></td></tr>
                  {CLASS_ORDER.map((k) => {
                    const w = sideMoves(0).filter((r) => r.cls === k).length, b = sideMoves(1).filter((r) => r.cls === k).length;
                    if (!w && !b && (k === "forced")) return null;
                    return (
                      <tr key={k}>
                        <td><span className="row gap-sm"><Badge cls={k} /> {CLASS_LABEL[k]}</span></td>
                        <td style={{ color: w ? CLASS_COLOR[k] : undefined }}>{w}</td>
                        <td style={{ color: b ? CLASS_COLOR[k] : undefined }}>{b}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {/* Jump straight to the big moments */}
              {review.some((r) => r.cls === "blunder" || r.cls === "mistake") && (
                <div className="row gap wrap">
                  {(["blunder", "mistake"] as const).map((k) => {
                    const idx = review.map((r, i) => (r.cls === k ? i : -1)).filter((i) => i >= 0);
                    if (!idx.length) return null;
                    const nextIdx = idx.find((i) => i + 1 > ply) ?? idx[0];
                    return <button key={k} className="btn btn-sm" onClick={() => setPly(nextIdx + 1)}><Badge cls={k} /> Next {CLASS_LABEL[k].toLowerCase()}</button>;
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <details>
          <summary>Load a PGN or FEN</summary>
          <textarea rows={5} value={input} onChange={(e) => setInput(e.target.value)} placeholder={'[Event "..."]\n1. e4 e5 2. Nf3 ...'} />
          {error && <p className="error small">{error}</p>}
          <div className="row gap">
            <button className="btn btn-sm" onClick={() => { const l = parseInput(input); if (typeof l === "string") setError(l); else { setError(""); setLine(l); setPly(l.uci.length); setReview(null); setEvals([]); } }}>Load</button>
            <button className="btn btn-sm" onClick={() => { setLine({ startFen: new Chess().fen(), uci: [], headers: {} }); setPly(0); setReview(null); setEvals([]); }}>Reset board</button>
          </div>
        </details>
        <div className="row gap wrap">
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(pgnText())}>Copy PGN</button>
          <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(fen)}>Copy FEN</button>
        </div>
      </aside>
    </div>
  );
}
