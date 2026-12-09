import { Chess } from "chess.js";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Board } from "../components/Board";
import { NavButtons } from "../components/MoveList";
import { api } from "../lib/api";
import { dests, isPromotion, sideOf } from "../lib/chess";
import { Engine, evalToBar, formatEval, type EngineLine } from "../lib/engine";
import { playMoveSound } from "../lib/sound";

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

type Review = { cls: string; loss: number }[];
const CLASS_LABEL: Record<string, string> = { best: "Best", good: "Good", inaccuracy: "Inaccuracy", mistake: "Mistake", blunder: "Blunder" };
const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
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
    setReview(null);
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

  const runReview = async () => {
    if (!positions.san.length) return;
    reviewEngine.current?.destroy();
    const e = new Engine();
    reviewEngine.current = e;
    const evals: number[] = [];
    setReviewProgress(0);
    for (let i = 0; i < positions.fens.length; i++) {
      const c = new Chess(positions.fens[i]);
      if (c.isCheckmate()) evals.push(c.turn() === "w" ? -10000 : 10000);
      else if (c.isGameOver()) evals.push(0);
      else {
        const r = await e.analyse(positions.fens[i], { multipv: 1, depth: 12 }, () => undefined);
        evals.push(toCp(r[0]));
      }
      setReviewProgress(Math.round(((i + 1) / positions.fens.length) * 100));
    }
    const res: Review = [];
    for (let i = 0; i < positions.san.length; i++) {
      const whiteMoved = new Chess(positions.fens[i]).turn() === "w";
      const before = whiteMoved ? winPct(evals[i]) : 100 - winPct(evals[i]);
      const after = whiteMoved ? winPct(evals[i + 1]) : 100 - winPct(evals[i + 1]);
      const loss = Math.max(0, before - after);
      const cls = loss < 2 ? "best" : loss < 6 ? "good" : loss < 12 ? "inaccuracy" : loss < 22 ? "mistake" : "blunder";
      res.push({ cls, loss });
    }
    setReview(res);
    setReviewProgress(null);
    e.destroy();
    reviewEngine.current = null;
  };

  const accuracy = (color: 0 | 1) => {
    if (!review) return null;
    const startW = new Chess(line.startFen).turn() === "w" ? 0 : 1;
    const own = review.filter((_, i) => (i + startW) % 2 === color);
    if (!own.length) return null;
    const acc = own.reduce((s, r) => s + Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * r.loss) - 3.1669)), 0) / own.length;
    return acc.toFixed(1);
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
            check={chess.inCheck()} shapes={engineOn ? shapes : []} onMove={onMove} isPromotion={(f, t) => isPromotion(chess, f, t)} />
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

        <div className="movelist">
          {positions.san.length === 0 && <p className="muted small">Make moves on the board, or paste a game below.</p>}
          {positions.san.map((s, i) => {
            const moveNo = startNo + Math.floor((i + (blackFirst ? 1 : 0)) / 2);
            const isWhite = (i + (blackFirst ? 1 : 0)) % 2 === 0;
            const cls = review?.[i]?.cls;
            return (
              <span key={i} className="mv-inline">
                {(isWhite || i === 0) && <span className="mv-no">{moveNo}.{!isWhite && ".."}</span>}
                <button className={`mv ${ply === i + 1 ? "active" : ""} ${cls ? `cls-${cls}` : ""}`} onClick={() => setPly(i + 1)} title={cls ? CLASS_LABEL[cls] : undefined}>{s}</button>
              </span>
            );
          })}
        </div>
        <NavButtons ply={ply} max={positions.san.length} setPly={setPly} />

        <div className="stack">
          {reviewProgress !== null ? <p className="small">Reviewing… {reviewProgress}%</p> : (
            <button className="btn" onClick={runReview} disabled={!positions.san.length}>Review the game move by move</button>
          )}
          {review && (
            <div className="review small">
              <p>Accuracy: White <strong>{accuracy(0) ?? "–"}</strong> · Black <strong>{accuracy(1) ?? "–"}</strong></p>
              <p>
                {(["inaccuracy", "mistake", "blunder"] as const).map((k) => (
                  <span key={k} className={`cls-${k}`}> {review.filter((r) => r.cls === k).length} {CLASS_LABEL[k].toLowerCase()}{review.filter((r) => r.cls === k).length === 1 ? "" : "s"} </span>
                ))}
              </p>
              {ply > 0 && review[ply - 1] && <p>Move {positions.san[ply - 1]}: <strong className={`cls-${review[ply - 1].cls}`}>{CLASS_LABEL[review[ply - 1].cls]}</strong></p>}
            </div>
          )}
        </div>

        <details>
          <summary>Load a PGN or FEN</summary>
          <textarea rows={5} value={input} onChange={(e) => setInput(e.target.value)} placeholder={'[Event "..."]\n1. e4 e5 2. Nf3 ...'} />
          {error && <p className="error small">{error}</p>}
          <div className="row gap">
            <button className="btn btn-sm" onClick={() => { const l = parseInput(input); if (typeof l === "string") setError(l); else { setError(""); setLine(l); setPly(l.uci.length); setReview(null); } }}>Load</button>
            <button className="btn btn-sm" onClick={() => { setLine({ startFen: new Chess().fen(), uci: [], headers: {} }); setPly(0); setReview(null); }}>Reset board</button>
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
