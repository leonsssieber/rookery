import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PuzzleBoard, usePuzzle } from "../components/PuzzleBoard";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dailyPuzzle, loadIndex, localPuzzleRating, markSeen, pickInRange, pickPuzzle, themeName, updateLocalPuzzleRating, type Puzzle } from "../lib/puzzles";
import { localPathView, OFFSET, pawnSvg, reportLocal, TIERS, type Difficulty, type PathResult, type PathView } from "../lib/path";
import { Flame, PathPanel, PathTrail } from "../components/PathPanel";

type Mode = "rated" | "path" | "custom" | "daily" | "timed" | "survival";
// Custom practice: a rating range relative to yours, any rating, or one you type in.
const RANGES = [
  { key: "near", label: "Around my rating", rel: [-100, 100] },
  { key: "easier", label: "Easier", rel: [-450, -150] },
  { key: "much-easier", label: "Much easier", rel: [-900, -450] },
  { key: "harder", label: "Harder", rel: [150, 450] },
  { key: "much-harder", label: "Much harder", rel: [450, 900] },
  { key: "any", label: "Any rating (random)", abs: [400, 3000] },
  { key: "range", label: "Choose a range…" },
] as const;
const MODES: { key: Mode; label: string; text: string }[] = [
  { key: "rated", label: "Rated", text: "Puzzles at your level; your rating moves up and down" },
  { key: "path", label: "Path", text: "Start easy and climb one level at a time" },
  { key: "custom", label: "Custom", text: "Pick a rating range and a theme; unrated" },
  { key: "daily", label: "Daily", text: "One puzzle for everyone, new every day" },
  { key: "timed", label: "3 min", text: "Solve as many as you can in 3 minutes" },
  { key: "survival", label: "Survival", text: "No clock; three mistakes and it's over" },
];
const num = (k: string, d: number) => { const v = Number(localStorage.getItem(k)); return Number.isFinite(v) && v > 0 ? v : d; };

export default function Puzzles() {
  const { user } = useAuth();
  const registered = !!user && !user.guest;
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("rookery.puzzleMode") as Mode) || "rated");
  const [range, setRange] = useState(() => localStorage.getItem("rookery.puzzleRange") || "near");
  const [rMin, setRMin] = useState(() => num("rookery.puzzleMin", 1000));
  const [rMax, setRMax] = useState(() => num("rookery.puzzleMax", 1400));
  const [theme, setTheme] = useState(() => localStorage.getItem("rookery.puzzleTheme") || "");
  const [path, setPath] = useState<PathView>(localPathView);
  const [pathResult, setPathResult] = useState<PathResult | null>(null);
  // Path mode opens on the map; "Solve puzzles" goes to the board.
  const [pathMap, setPathMap] = useState(true);
  const [difficulty, setDifficultyState] = useState<Difficulty>(() => (localStorage.getItem("rookery.pathDifficulty") as Difficulty) || "medium");
  const setDifficulty = (d: Difficulty) => { setDifficultyState(d); localStorage.setItem("rookery.pathDifficulty", d); };
  // Accounts keep their path on the server: wait for it before picking a path puzzle.
  const [pathReady, setPathReady] = useState(!registered);
  const [empty, setEmpty] = useState(false);
  const [themes, setThemes] = useState<[string, number][]>([]);
  const [rating, setRating] = useState<number>(() => localPuzzleRating().rating);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [lastDiff, setLastDiff] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);

  // run modes
  const [run, setRun] = useState<{ score: number; mistakes: number; level: number; endsAt: number | null; over: boolean } | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    loadIndex().then((i) => { setThemes(Object.entries(i.themes).sort((a, b) => b[1] - a[1])); });
    if (registered) {
      api("/puzzles/stats").then((s) => setRating(s.rating)).catch(() => undefined);
      api("/puzzles/path").then(setPath).catch(() => undefined).finally(() => setPathReady(true));
    }
  }, [registered]);

  const customRange = (): [number, number] => {
    const r = RANGES.find((x) => x.key === range) ?? RANGES[0];
    if ("rel" in r) return [Math.max(400, rating + r.rel[0]), Math.max(500, rating + r.rel[1])];
    if ("abs" in r) return [r.abs[0], r.abs[1]];
    return [Math.min(rMin, rMax), Math.max(rMin, rMax)];
  };

  const next = useCallback(async (m: Mode = mode, runLevel?: number) => {
    setLastDiff(null); setEmpty(false);
    let p: Puzzle | null;
    if (m === "daily") p = await dailyPuzzle();
    else if (m === "path") { if (!pathReady) return; const t = path.target + OFFSET[difficulty]; p = await pickInRange({ min: Math.max(300, t - 100), max: t + 100 }); }
    else if (m === "custom") { const [min, max] = customRange(); p = await pickInRange({ min, max, theme: theme || undefined }); }
    else if (m === "timed" || m === "survival") p = await pickPuzzle({ rating: runLevel ?? 600, spread: 150 });
    else p = await pickPuzzle({ rating, spread: 150 });
    if (!p) setEmpty(true);
    setPuzzle(p);
  }, [mode, rating, theme, range, rMin, rMax, path.level, path.target, pathReady, difficulty]);

  const chooseMode = (m: Mode) => { if (m === "path") setPathMap(true); setMode(m); localStorage.setItem("rookery.puzzleMode", m); };
  useEffect(() => { if (mode !== "timed" && mode !== "survival") void next(mode); else { setPuzzle(null); setRun(null); } }, [mode, theme, range, pathReady]);
  // A new difficulty on the path takes effect with a fresh puzzle (unless one is half-solved).
  const firstDiff = useRef(true);
  useEffect(() => { if (firstDiff.current) { firstDiff.current = false; return; } if (mode === "path") { setPathResult(null); void next("path"); } }, [difficulty]);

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
    if (mode === "path") {
      // Accounts: the server computes the points; if it refuses, nothing changes.
      const out: PathResult | null = registered ? await api<PathResult>("/puzzles/path", { body: { puzzleId: puzzle.id, solved } }).catch(() => null) : reportLocal(puzzle.rating, solved);
      if (!out) return;
      setPath(out); setPathResult(out);
      return;
    }
    if (mode === "rated") {
      if (registered) {
        const r = await api("/puzzles/result", { body: { puzzleId: puzzle.id, rating: puzzle.rating, solved } }).catch(() => null);
        if (r) { setRating(r.rating); setLastDiff(r.rated ? r.diff : null); }
      } else {
        const r = updateLocalPuzzleRating(puzzle.rating, solved);
        setRating(r.rating); setLastDiff(r.diff);
      }
    }
  }, [puzzle, mode, registered, next]);

  // Like chess.com: a wrong move stays on the board until Retry. Timed runs move on by themselves.
  const state = usePuzzle(puzzle, onResult, { stopOnMistake: mode !== "timed" && mode !== "survival" });
  const autoNext = useRef(localStorage.getItem("rookery.autoNext") === "on");

  useEffect(() => {
    if (state.clean && autoNext.current && mode !== "timed" && mode !== "survival" && mode !== "daily") {
      const t = setTimeout(() => next(), 900);
      return () => clearTimeout(t);
    }
  }, [state.status, state.clean]);

  const startRun = () => {
    setRun({ score: 0, mistakes: 0, level: 600, endsAt: mode === "timed" ? Date.now() + 180_000 : null, over: false });
    void next(mode, 600);
  };

  const isRun = mode === "timed" || mode === "survival";
  const toMove = state.solverColor === "w" ? "White" : "Black";
  const done = state.status === "solved" || state.status === "failed";
  // Finished the line after a wrong move or a hint: solved, but the first try already counted as a miss.
  const late = state.status === "solved" && !state.clean;
  const solvedTitle = late ? (state.slip === "hint" ? "Solved with a hint" : "Solved after a mistake") : "Solved!" + (streak > 1 ? ` ${streak} in a row` : "");
  const statusCls = `${state.status}${state.status === "playing" && state.good ? " good" : ""}${late ? " late" : ""}`;
  const statusTitle = !puzzle ? "" : state.uci.length === 0 ? "Opponent moves…" :
    state.status === "playing" ? (state.good ? "Correct, keep going" : `${toMove} to move`) :
    state.status === "wrong" ? "Incorrect" :
    state.status === "solved" ? solvedTitle : "Solution shown";
  const statusSub = !puzzle ? "" : state.uci.length === 0 ? "Watch the last move" :
    state.status === "playing" ? (state.hint ? "Move the highlighted piece" : state.good ? "Find the next move" : "Find the best move") :
    state.status === "wrong" ? (state.wrong ? "Retry, or see the solution" : "Try again") :
    mode === "path" && pathResult ? (pathResult.gained ? `+${pathResult.gained} points${pathResult.levelUp ? ` · ${TIERS[pathResult.tier]} ${pathResult.tierLevel}!` : ""}` : "No points this time") :
    mode === "rated" && lastDiff !== null ? `Rating ${rating} (${lastDiff >= 0 ? "+" : ""}${lastDiff})` :
    `Puzzle rated ${puzzle.rating}`;
  const showBoard = !!puzzle && (!isRun || (!!run && !run.over));
  const onMap = mode === "path" && pathMap;
  const pathPct = Math.min(100, (path.levelPoints / path.levelNeed) * 100);

  return (
    <div className={`game-layout puzzles-page${onMap ? " on-map" : ""}${showBoard && !onMap ? " solving" : ""}`}>
      <div className="board-col">
        {/* Phone only: modes, then a status bubble above the board */}
        <div className="pz-m pz-modes" role="tablist" aria-label="Puzzle mode">
          {MODES.map((m) => (
            <button key={m.key} role="tab" aria-selected={mode === m.key} className={mode === m.key ? "active" : ""} onClick={() => chooseMode(m.key)}>{m.label}</button>
          ))}
        </div>
        {showBoard && !onMap && (
          <div className={`pz-m pz-bubble ${statusCls}`} role="status">
            <span className={`pz-side side-${state.solverColor}`} aria-hidden="true" />
            <span className="pz-text"><strong>{statusTitle}</strong><span>{statusSub}</span></span>
            {done && <span className="pz-tick"><Icon name={state.status === "solved" ? "check" : "eye"} size={18} /></span>}
          </div>
        )}
        {onMap ? <PathTrail view={path} onStart={() => { setPathMap(false); if (!puzzle) void next("path"); }} /> : puzzle && (!isRun || (run && !run.over)) ? (
          <PuzzleBoard puzzle={puzzle} state={state} />
        ) : (
          <div className="board-placeholder card">
            {isRun ? (
              <div className="stack center">
                <h2>{mode === "timed" ? "3-minute run" : "Survival"}</h2>
                <p className="muted">{MODES.find((m) => m.key === mode)?.text}</p>
                {run?.over && <p className="big">Score: {run.score}</p>}
                <p className="muted">Best: {localStorage.getItem(`rookery.best.${mode}`) || 0}</p>
                <button className="btn btn-primary" onClick={startRun}>{run?.over ? "Try again" : "Start"}</button>
              </div>
            ) : empty ? (
              <p className="muted">No new puzzles in this range{theme ? " with this theme" : ""}. Try a wider range.</p>
            ) : <p className="muted">Loading puzzle…</p>}
          </div>
        )}
        {showBoard && !onMap && (
          <div className="pz-m pz-info">
            {mode === "rated" && <><span className="muted">Rating</span><strong>{rating}</strong>{lastDiff !== null && <span className={lastDiff >= 0 ? "pos" : "neg"}>{lastDiff >= 0 ? `+${lastDiff}` : lastDiff}</span>}{streak > 1 && <span className="path-streak hot"><Flame /> {streak}</span>}</>}
            {mode === "path" && <>
              <span className="pz-pawn" dangerouslySetInnerHTML={{ __html: pawnSvg(path.tier, 18, "info") }} />
              <strong>{TIERS[path.tier]} {path.tierLevel}</strong>
              <span className="path-bar pz-bar"><span style={{ width: `${pathPct}%` }} /></span>
              <span className={`path-streak ${path.streak >= 2 ? "hot" : ""}`}><Flame /> {path.streak}</span>
            </>}
            {mode === "custom" && <><span className="muted">Practice</span><strong>{customRange()[0]}–{customRange()[1]}</strong><span className="muted small">unrated</span></>}
            {mode === "daily" && <><span className="muted">Daily puzzle</span><strong>{new Date().toLocaleDateString()}</strong></>}
            {isRun && run && <>{mode === "timed" ? <strong>{Math.floor(timeLeft / 60000)}:{String(Math.floor((timeLeft % 60000) / 1000)).padStart(2, "0")}</strong> : <strong>Mistakes {run.mistakes}/3</strong>}<span>Solved {run.score}</span></>}
          </div>
        )}
        {showBoard && !onMap && !isRun && (
          <div className="pz-m pz-actions">
            {!done ? (
              <>
                {state.wrong ? <>
                  <button onClick={state.showSolution}><Icon name="eye" size={22} />Solution</button>
                  <button className="pz-next" onClick={state.takeBack}><Icon name="retry" size={22} />Retry</button>
                </> : <>
                  <button onClick={state.useHint} disabled={state.hint}><Icon name="bulb" size={22} />Hint</button>
                  <button onClick={state.showSolution}><Icon name="eye" size={22} />Solution</button>
                </>}
                {mode === "path" ? <button onClick={() => setPathMap(true)}><Icon name="grid" size={22} />Map</button>
                  : mode !== "daily" ? <button onClick={() => next()}><Icon name="next" size={22} />Skip</button> : null}
              </>
            ) : (
              <>
                <Link to={`/analysis?fen=${encodeURIComponent(puzzle!.fen)}&moves=${puzzle!.moves.join(",")}`}><Icon name="analysis" size={22} />Analysis</Link>
                {mode !== "daily" ? <button className="pz-next" onClick={() => next()}><Icon name="next" size={22} />Next</button>
                  : <span className="pz-next done-today">Come back tomorrow</span>}
                <button onClick={state.retry}><Icon name="retry" size={22} />Retry</button>
              </>
            )}
          </div>
        )}
      </div>

      <aside className="side-panel card puzzle-panel">
        <h1 className="panel-head"><Icon name="puzzle" size={26} /> Puzzles</h1>
        <div className="mode-tabs" role="tablist">
          {MODES.map((m) => (
            <button key={m.key} role="tab" title={m.text} aria-selected={mode === m.key} className={mode === m.key ? "active" : ""} onClick={() => chooseMode(m.key)}>{m.label}</button>
          ))}
        </div>

        {mode === "path" && <PathPanel view={path} result={pathResult} difficulty={difficulty} setDifficulty={setDifficulty} onMap={onMap ? undefined : () => setPathMap(true)} />}
        {mode === "rated" && (
          <div className="rating-big">
            <small>Rating</small>
            <strong>{rating}</strong>
            {lastDiff !== null ? <span className={lastDiff >= 0 ? "pos" : "neg"}>{lastDiff >= 0 ? `+${lastDiff}` : lastDiff}</span>
              : !registered && <Link className="small" to="/register" title="Guest ratings are kept on this device only">Save it</Link>}
          </div>
        )}
        {isRun && run && !run.over && (
          <div className="rating-big">
            {mode === "timed" ? <><small>Time</small><strong>{Math.floor(timeLeft / 60000)}:{String(Math.floor((timeLeft % 60000) / 1000)).padStart(2, "0")}</strong></> : <><small>Mistakes</small><strong>{run.mistakes}/3</strong></>}
            <span>Solved {run.score}</span>
          </div>
        )}

        {puzzle && (!isRun || (run && !run.over)) && (
          <div className={`puzzle-status ${statusCls}`} role="status">
            <span className="ic"><Icon name={state.status === "wrong" ? "cross" : state.status === "solved" || (state.status === "playing" && state.good) ? "check" : state.status === "failed" ? "eye" : "next"} size={16} /></span>
            {state.uci.length === 0 ? "Opponent moves…" :
              state.status === "playing" ? (state.good ? "Correct, keep going" : `${toMove} to move`) :
              state.status === "wrong" ? (state.wrong ? "Incorrect" : "Incorrect, try again") :
              state.status === "solved" ? solvedTitle : "Solution shown"}
          </div>
        )}
        {puzzle && !isRun && (state.status === "solved" || state.status === "failed") && (
          <p className="small muted puzzle-info">
            {puzzle.rating}{puzzle.source === "own" ? "?" : ""} · {puzzle.themes.filter((t) => t !== "generated").slice(0, 3).map(themeName).join(", ")}
            {puzzle.source === "lichess" && <> · <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">source</a></>}
          </p>
        )}

        <div className="panel-foot">
          {mode === "custom" && (
            <div className="custom-opts">
              <p className="small muted">Practice: these puzzles don't change your rating.</p>
              <label className="small">Rating
                <select value={range} onChange={(e) => { setRange(e.target.value); localStorage.setItem("rookery.puzzleRange", e.target.value); }}>
                  {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                </select>
              </label>
              {range === "range" && (
                <div className="range-row">
                  <input type="number" min={400} max={3000} step={50} value={rMin} aria-label="Lowest rating" onChange={(e) => { setRMin(Number(e.target.value)); localStorage.setItem("rookery.puzzleMin", e.target.value); }} />
                  <span className="muted">to</span>
                  <input type="number" min={400} max={3000} step={50} value={rMax} aria-label="Highest rating" onChange={(e) => { setRMax(Number(e.target.value)); localStorage.setItem("rookery.puzzleMax", e.target.value); }} />
                  <button className="btn btn-sm" onClick={() => next()}>Go</button>
                </div>
              )}
              <label className="small">Theme
                <select value={theme} onChange={(e) => { setTheme(e.target.value); localStorage.setItem("rookery.puzzleTheme", e.target.value); }}>
                  <option value="">All themes</option>
                  <option value="generated">Rookery originals</option>
                  {themes.filter(([t]) => t !== "generated").map(([t]) => <option key={t} value={t}>{themeName(t)}</option>)}
                </select>
              </label>
            </div>
          )}
          {(mode === "rated" || mode === "custom" || mode === "path") && (
            <div className="puzzle-opts">
              <label className="check small" title="Jump to the next puzzle after solving">
                <input type="checkbox" defaultChecked={autoNext.current} onChange={(e) => { autoNext.current = e.target.checked; localStorage.setItem("rookery.autoNext", e.target.checked ? "on" : "off"); }} />
                Auto next
              </label>
            </div>
          )}
          {puzzle && !isRun && (
            <div className="icon-bar">
              {(state.status === "playing" || state.status === "wrong") && (
                <>
                  {state.wrong ? <button className="btn btn-primary" onClick={state.takeBack} title="Retry: take the move back" aria-label="Retry"><Icon name="retry" size={24} /></button>
                    : <button className="btn" onClick={state.useHint} disabled={state.hint} title="Hint" aria-label="Hint"><Icon name="bulb" size={24} /></button>}
                  <button className="btn" onClick={state.showSolution} title="Show solution" aria-label="Show solution"><Icon name="eye" size={24} /></button>
                </>
              )}
              {(state.status === "solved" || state.status === "failed") && (
                <>
                  <Link className="btn" to={`/analysis?fen=${encodeURIComponent(puzzle.fen)}&moves=${puzzle.moves.join(",")}`} title="Analyse" aria-label="Analyse"><Icon name="analysis" size={24} /></Link>
                  <button className="btn" onClick={state.retry} title="Retry" aria-label="Retry"><Icon name="retry" size={24} /></button>
                </>
              )}
              {(state.status === "solved" || state.status === "failed" || mode !== "daily") && (
                <button className={`btn ${state.status === "solved" || state.status === "failed" ? "btn-primary" : ""}`} onClick={() => next()} title={state.status === "solved" || state.status === "failed" ? "Next puzzle" : "Skip"} aria-label={state.status === "solved" || state.status === "failed" ? "Next puzzle" : "Skip"}><Icon name="next" size={26} /></button>
              )}
            </div>
          )}
        </div>
        <p className="small muted puzzle-extra">Learn the squares: <Link to="/coordinates">Coordinates trainer</Link></p>
      </aside>
    </div>
  );
}
