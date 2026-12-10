import { useEffect, useRef, useState } from "react";
import { sound } from "../lib/sound";

// Board vision trainer: name the square as fast as you can, 30 seconds per round.
const FILES = "abcdefgh";
const ROUND_MS = 30_000;
const BEST_KEY = "rookery.coordsBest";
const AUTO_KEY = "rookery.coordsAuto";
const AUTO_WAIT = 4; // seconds between rounds with auto continue
type Side = "white" | "black";
type Mode = "find" | "name";

const randSquare = (not?: string) => {
  let s: string;
  do s = FILES[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); while (s === not);
  return s;
};
const loadBest = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || "{}"); } catch { return {}; } };

export default function Coordinates() {
  const [side, setSide] = useState<Side>("white");
  const [mode, setMode] = useState<Mode>("find");
  const [labels, setLabels] = useState(true);
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState(randSquare());
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [left, setLeft] = useState(ROUND_MS);
  const [flash, setFlash] = useState<{ sq: string; ok: boolean } | null>(null);
  const [best, setBest] = useState(loadBest);
  const [last, setLast] = useState<number | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const end = useRef(0);
  const [auto, setAuto] = useState(() => localStorage.getItem(AUTO_KEY) === "on");
  const [countdown, setCountdown] = useState<number | null>(null);
  const toggleAuto = (v: boolean) => { setAuto(v); localStorage.setItem(AUTO_KEY, v ? "on" : "off"); if (!v) setCountdown(null); };
  const key = `${mode}-${side}`;

  const makeChoices = (t: string) => {
    const set = new Set([t]);
    while (set.size < 4) set.add(randSquare());
    return [...set].sort(() => Math.random() - 0.5);
  };

  const start = () => {
    const t = randSquare();
    setTarget(t); setChoices(makeChoices(t)); setScore(0); setMisses(0); setLast(null); setLeft(ROUND_MS);
    end.current = Date.now() + ROUND_MS;
    setRunning(true);
  };

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const l = end.current - Date.now();
      if (l > 0) { setLeft(l); return; }
      setLeft(0); setRunning(false);
      sound.end();
    }, 100);
    return () => clearInterval(id);
  }, [running]);

  // Save the best score when a round ends
  useEffect(() => {
    if (running || left > 0) return;
    setLast(score);
    if (score > (best[key] || 0)) { const b = { ...best, [key]: score }; setBest(b); localStorage.setItem(BEST_KEY, JSON.stringify(b)); }
    if (auto) setCountdown(AUTO_WAIT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  // Auto continue: count down after a round, then start the next one.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) { setCountdown(null); start(); return; }
    const t = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const answer = (sq: string) => {
    if (!running) return;
    const ok = sq === target;
    setFlash({ sq: mode === "find" ? sq : target, ok });
    setTimeout(() => setFlash(null), 250);
    if (ok) {
      setScore((s) => s + 1);
      sound.move();
      const t = randSquare(target);
      setTarget(t); setChoices(makeChoices(t));
    } else {
      setMisses((m) => m + 1);
      sound.wrong();
    }
  };

  const ranks = side === "white" ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = side === "white" ? [...FILES] : [...FILES].reverse();

  return (
    <div className="game-layout coords">
      <div className="board-col">
        <div className="coords-board" role="grid" aria-label="Chessboard">
          {ranks.map((r, ri) => files.map((f, fi) => {
            const sq = f + r;
            const light = (FILES.indexOf(f) + r) % 2 === 1;
            const cls = flash?.sq === sq ? (flash.ok ? "ok" : "bad") : mode === "name" && running && sq === target ? "target" : "";
            return (
              <button key={sq} className={`coords-sq ${light ? "light" : "dark"} ${cls}`} onClick={() => mode === "find" && answer(sq)} aria-label={sq} tabIndex={mode === "find" && running ? 0 : -1}>
                {labels && fi === 0 && <span className="lbl rank">{r}</span>}
                {labels && ri === 7 && <span className="lbl file">{f}</span>}
              </button>
            );
          }))}
          {running && mode === "find" && <div className="coords-target" aria-live="polite">{target}</div>}
        </div>
      </div>

      <aside className="side-panel card coords-panel">
        <h1>Coordinates</h1>
        <p className="small muted">Learn the board's squares by heart, so you can read and calculate faster. 30 seconds per round.</p>
        {!running && (<>
          <div className="seg-row">
            <span className="small">Mode</span>
            <div className="seg">
              <button className={mode === "find" ? "on" : ""} onClick={() => setMode("find")}>Find the square</button>
              <button className={mode === "name" ? "on" : ""} onClick={() => setMode("name")}>Name the square</button>
            </div>
          </div>
          <div className="seg-row">
            <span className="small">Play as</span>
            <div className="seg">
              <button className={side === "white" ? "on" : ""} onClick={() => setSide("white")}>White</button>
              <button className={side === "black" ? "on" : ""} onClick={() => setSide("black")}>Black</button>
            </div>
          </div>
          <label className="check small"><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Show coordinates on the board</label>
          <label className="check small" title="Start the next round by itself a few seconds after one ends">
            <input type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} /> Auto continue
          </label>
          {countdown !== null ? (
            <div className="row gap">
              <button className="btn btn-primary" onClick={() => { setCountdown(null); start(); }}>Next round in {countdown}…</button>
              <button className="btn btn-ghost" onClick={() => setCountdown(null)}>Stop</button>
            </div>
          ) : <button className="btn btn-primary" onClick={start}>Start</button>}
        </>)}
        {running && (<>
          <div className="coords-time" aria-label="Time left"><i style={{ width: `${(left / ROUND_MS) * 100}%` }} /></div>
          {mode === "name" && (
            <div className="coords-choices">
              {choices.map((c) => <button key={c} className="btn" onClick={() => answer(c)}>{c}</button>)}
            </div>
          )}
          <button className="btn btn-sm btn-ghost" onClick={() => { end.current = Date.now(); }}>End round</button>
        </>)}
        <div className="coords-score">
          <div><small>Score</small><strong>{score}</strong></div>
          <div><small>Misses</small><strong>{misses}</strong></div>
          <div><small>Best ({mode === "find" ? "find" : "name"}, {side})</small><strong>{best[key] || 0}</strong></div>
        </div>
        {last !== null && !running && <p className="small">{last >= (best[key] || 0) && last > 0 ? "New best! " : ""}You got {last} in 30 seconds{misses ? ` with ${misses} ${misses === 1 ? "miss" : "misses"}` : ""}.</p>}
      </aside>
    </div>
  );
}
