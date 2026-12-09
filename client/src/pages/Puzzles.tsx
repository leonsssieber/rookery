import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PuzzleBoard, usePuzzle } from "../components/PuzzleBoard";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dailyPuzzle, loadIndex, loadOwn, localPuzzleRating, markSeen, pickPuzzle, themeName, updateLocalPuzzleRating, type Puzzle } from "../lib/puzzles";

type Mode = "rated" | "daily" | "themes" | "originals" | "timed" | "survival";
const DIFFICULTY = [
  { key: "easiest", label: "Easiest", offset: -600 },
  { key: "easier", label: "Easier", offset: -300 },
  { key: "normal", label: "Normal", offset: 0 },
  { key: "harder", label: "Harder", offset: 300 },
  { key: "hardest", label: "Hardest", offset: 600 },
];
const MODES: { key: Mode; label: string; text: string }[] = [
  { key: "rated", label: "Rated", text: "Puzzles at your level. Your puzzle rating goes up and down." },
  { key: "daily", label: "Daily", text: "One puzzle for everyone, new every day." },
  { key: "themes", label: "By theme", text: "Train one pattern: forks, pins, mates, endgames…" },
  { key: "originals", label: "Originals", text: "Positions our own Stockfish generator found. Ratings are estimates." },
  { key: "timed", label: "3-minute run", text: "Solve as many as you can in 3 minutes. They get harder." },
  { key: "survival", label: "Survival", text: "No clock. Three mistakes and the run is over." },
];

export default function Puzzles() {
  const { user } = useAuth();
  const registered = !!user && !user.guest;
  const [mode, setMode] = useState<Mode>("rated");
  const [difficulty, setDifficulty] = useState(() => localStorage.getItem("rookery.puzzleDifficulty") || "normal");
  const [theme, setTheme] = useState(() => localStorage.getItem("rookery.puzzleTheme") || "fork");
  const [themes, setThemes] = useState<[string, number][]>([]);
  const [rating, setRating] = useState<number>(() => localPuzzleRating().rating);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [lastDiff, setLastDiff] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [streak, setStreak] = useState(0);

  // run modes
  const [run, setRun] = useState<{ score: number; mistakes: number; level: number; endsAt: number | null; over: boolean } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    loadIndex().then((i) => { setThemes(Object.entries(i.themes).sort((a, b) => b[1] - a[1])); setTotal(i.total); });
    if (registered) api("/puzzles/stats").then((s) => setRating(s.rating)).catch(() => undefined);
  }, [registered]);

  const offset = DIFFICULTY.find((d) => d.key === difficulty)?.offset ?? 0;

  const next = useCallback(async (m: Mode = mode, runLevel?: number) => {
    setLastDiff(null);
    let p: Puzzle;
    if (m === "daily") p = await dailyPuzzle();
    else if (m === "originals") {
      const own = await loadOwn();
      if (!own.length) { setPuzzle(null); return; }
      const near = own.filter((x) => Math.abs(x.rating - (rating + offset)) < 400);
      const list = near.length ? near : own;
      p = list[Math.floor(Math.random() * list.length)];
    } else if (m === "timed" || m === "survival") p = await pickPuzzle({ rating: runLevel ?? 600, spread: 150 });
    else p = await pickPuzzle({ rating: rating + offset, theme: m === "themes" ? theme : undefined, spread: 150 });
    setPuzzle(p);
  }, [mode, rating, offset, theme]);

  useEffect(() => { if (mode !== "timed" && mode !== "survival") void next(mode); else { setPuzzle(null); setRun(null); } }, [mode, theme, difficulty]);

  useEffect(() => {
    if (!run?.endsAt || run.over) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [run?.endsAt, run?.over]);
  const timeLeft = run?.endsAt ? Math.max(0, run.endsAt - now) : 0;
  useEffect(() => {
    if (run && run.endsAt && !run.over && timeLeft === 0) finishRun(run.score);
  }, [timeLeft]);

  const finishRun = (score: number) => {
    const key = `rookery.best.${mode}`;
    const best = Number(localStorage.getItem(key) || 0);
    if (score > best) localStorage.setItem(key, String(score));
    setRun((r) => (r ? { ...r, over: true } : r));
  };

  const onResult = useCallback(async (solved: boolean) => {
    if (!puzzle) return;
    markSeen(puzzle.id);
    if (mode === "timed" || mode === "survival") {
      setRun((r) => {
        if (!r || r.over) return r;
        const score = r.score + (solved ? 1 : 0);
        const mistakes = r.mistakes + (solved ? 0 : 1);
        const level = r.level + (solved ? 80 : 0);
        const over = mode === "survival" && mistakes >= 3;
        if (over) setTimeout(() => finishRun(score), 0);
        if (!over) setTimeout(() => next(mode, level), solved ? 250 : 900);
        return { ...r, score, mistakes, level, over: false };
      });
      return;
    }
    setStreak((s) => (solved ? s + 1 : 0));
    if (mode === "rated" || mode === "themes") {
      if (registered) {
        const r = await api("/puzzles/result", { body: { puzzleId: puzzle.id, rating: puzzle.rating, solved } }).catch(() => null);
        if (r) { setRating(r.rating); setLastDiff(r.rated ? r.diff : null); }
      } else {
        const r = updateLocalPuzzleRating(puzzle.rating, solved);
        setRating(r.rating); setLastDiff(r.diff);
      }
    }
  }, [puzzle, mode, registered, next]);

  const state = usePuzzle(puzzle, onResult);
  const autoNext = useRef(localStorage.getItem("rookery.autoNext") === "on");

  useEffect(() => {
    if (state.status === "solved" && autoNext.current && mode !== "timed" && mode !== "survival" && mode !== "daily") {
      const t = setTimeout(() => next(), 900);
      return () => clearTimeout(t);
    }
  }, [state.status]);

  const startRun = () => {
    setRun({ score: 0, mistakes: 0, level: 600, endsAt: mode === "timed" ? Date.now() + 180_000 : null, over: false });
    void next(mode, 600);
  };

  const isRun = mode === "timed" || mode === "survival";
  const toMove = state.solverColor === "w" ? "White" : "Black";

  return (
    <div className="game-layout">
      <div className="board-col">
        {puzzle && (!isRun || (run && !run.over)) ? (
          <PuzzleBoard puzzle={puzzle} state={state} />
        ) : (
          <div className="board-placeholder card">
            {isRun ? (
              <div className="stack center">
                <h2>{mode === "timed" ? "3-minute run" : "Survival"}</h2>
                {run?.over && <p className="big">Score: {run.score}</p>}
                <p className="muted">Best: {localStorage.getItem(`rookery.best.${mode}`) || 0}</p>
                <button className="btn btn-primary" onClick={startRun}>{run?.over ? "Try again" : "Start"}</button>
              </div>
            ) : mode === "originals" ? (
              <p className="muted">No original puzzles generated yet. Run <code>node tools/generate-puzzles.mjs</code>.</p>
            ) : <p className="muted">Loading puzzle…</p>}
          </div>
        )}
      </div>

      <aside className="side-panel card">
        <div className="mode-tabs" role="tablist">
          {MODES.map((m) => (
            <button key={m.key} role="tab" aria-selected={mode === m.key} className={mode === m.key ? "active" : ""} onClick={() => setMode(m.key)}>{m.label}</button>
          ))}
        </div>
        <p className="muted small">{MODES.find((m) => m.key === mode)?.text}</p>

        {(mode === "rated" || mode === "themes") && (
          <div className="puzzle-rating">
            <span>Puzzle rating</span> <strong>{rating}</strong>
            {lastDiff !== null && <span className={lastDiff >= 0 ? "pos" : "neg"}>{lastDiff >= 0 ? `+${lastDiff}` : lastDiff}</span>}
            {!registered && <span className="small muted"> (saved on this device – <Link to="/register">sign up</Link> to keep it)</span>}
          </div>
        )}
        {(mode === "rated" || mode === "themes" || mode === "originals") && (
          <label>Difficulty{" "}
            <select value={difficulty} onChange={(e) => { setDifficulty(e.target.value); localStorage.setItem("rookery.puzzleDifficulty", e.target.value); }}>
              {DIFFICULTY.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
            </select>
          </label>
        )}
        {mode === "themes" && (
          <label>Theme{" "}
            <select value={theme} onChange={(e) => { setTheme(e.target.value); localStorage.setItem("rookery.puzzleTheme", e.target.value); }}>
              {themes.filter(([t]) => t !== "generated").map(([t, n]) => <option key={t} value={t}>{themeName(t)} ({n.toLocaleString()})</option>)}
            </select>
          </label>
        )}
        {isRun && run && !run.over && (
          <div className="run-stats">
            {mode === "timed" && <div className="clock">{Math.floor(timeLeft / 60000)}:{String(Math.floor((timeLeft % 60000) / 1000)).padStart(2, "0")}</div>}
            <div>Solved <strong>{run.score}</strong></div>
            {mode === "survival" && <div>Mistakes <strong>{run.mistakes}/3</strong></div>}
          </div>
        )}

        {puzzle && (!isRun || (run && !run.over)) && (
          <div className="stack">
            <div className={`puzzle-status ${state.status}`}>
              {state.uci.length === 0 ? "Watch the opponent's move…" :
                state.status === "playing" ? `${toMove} to move. Find the best move.` :
                state.status === "wrong" ? "That's not it. Try again." :
                state.status === "solved" ? "Solved!" : "Solution shown."}
            </div>
            {!isRun && (
              <>
                <div className="actions">
                  {(state.status === "playing" || state.status === "wrong") && (
                    <>
                      <button className="btn" onClick={state.useHint} disabled={state.hint}>Hint</button>
                      <button className="btn" onClick={state.showSolution}>Show solution</button>
                    </>
                  )}
                  {(state.status === "solved" || state.status === "failed" || mode !== "daily") && (
                    <button className="btn btn-primary" onClick={() => next()}>{state.status === "solved" || state.status === "failed" ? "Next puzzle" : "Skip"}</button>
                  )}
                  {(state.status === "solved" || state.status === "failed") && (
                    <Link className="btn" to={`/analysis?fen=${encodeURIComponent(puzzle.fen)}&moves=${puzzle.moves.join(",")}`}>Analyse</Link>
                  )}
                </div>
                {(state.status === "solved" || state.status === "failed") && (
                  <p className="small muted">
                    Rated {puzzle.rating}{puzzle.source === "own" ? " (estimate)" : ""} · {puzzle.themes.filter((t) => t !== "generated").slice(0, 4).map(themeName).join(", ")}
                    {puzzle.source === "lichess" && <> · <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">source</a></>}
                  </p>
                )}
                <label className="check small">
                  <input type="checkbox" defaultChecked={autoNext.current} onChange={(e) => { autoNext.current = e.target.checked; localStorage.setItem("rookery.autoNext", e.target.checked ? "on" : "off"); }} />
                  Jump to the next puzzle after solving
                </label>
                {streak > 1 && <p className="small">{streak} solved in a row.</p>}
              </>
            )}
          </div>
        )}
        <p className="small muted">{total ? `${total.toLocaleString()} puzzles from the Lichess database (CC0), plus Rookery originals.` : ""}</p>
      </aside>
    </div>
  );
}
