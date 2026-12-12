import { Chess } from "chess.js";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Board } from "../components/Board";
import { Icon } from "../components/Icon";
import { PuzzleBoard, usePuzzle } from "../components/PuzzleBoard";
import { dests, isPromotion, sideOf } from "../lib/chess";
import { LESSONS, lessonsDone, markLessonDone, type Lesson, type LessonStep } from "../lib/lessons";
import { markSeen, pickInRange, type Puzzle } from "../lib/puzzles";
import { playMoveSound, sound } from "../lib/sound";

const PRACTICE = 3;

export default function Lessons() {
  const { id } = useParams();
  const lesson = LESSONS.find((l) => l.id === id);
  if (id && lesson) return <LessonView key={lesson.id} lesson={lesson} />;
  return <LessonList />;
}

function LessonList() {
  const done = lessonsDone();
  return (
    <div className="page lessons">
      <h1>Lessons</h1>
      <p className="muted">Short lessons on the ideas that win most games: a few explained positions, your own moves, then three practice puzzles. Free, and your progress stays on this device.</p>
      <ol className="lesson-list">
        {LESSONS.map((l, i) => (
          <li key={l.id}>
            <Link to={`/lessons/${l.id}`} className={`lesson-card ${done.has(l.id) ? "done" : ""}`}>
              <span className="lesson-no" aria-hidden="true">{done.has(l.id) ? <Icon name="check" size={18} /> : i + 1}</span>
              <span className="lesson-text">
                <strong>{l.title}</strong>
                <span className="small muted">{l.summary}</span>
              </span>
              <span className="lesson-level small">{l.level}{done.has(l.id) ? " · done" : ""}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

function LessonView({ lesson }: { lesson: Lesson }) {
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);
  const total = lesson.steps.length + PRACTICE;
  const inPractice = stepIdx >= lesson.steps.length;
  const idx = LESSONS.indexOf(lesson);
  const next = LESSONS[idx + 1];
  return (
    <div className="game-layout lesson-view">
      {inPractice
        ? <Practice lesson={lesson} onDone={() => markLessonDone(lesson.id)} next={next} />
        : <StepView key={stepIdx} step={lesson.steps[stepIdx]} onNext={() => setStepIdx((s) => s + 1)} header={
            <>
              <div className="row between"><Link to="/lessons" className="small">← All lessons</Link><span className="small muted">Step {stepIdx + 1} of {total}</span></div>
              <h1>{lesson.title}</h1>
              <div className="lesson-progress" aria-hidden="true"><i style={{ width: `${(stepIdx / total) * 100}%` }} /></div>
            </>
          } back={stepIdx > 0 ? () => setStepIdx((s) => s - 1) : () => navigate("/lessons")} />}
    </div>
  );
}

const AUTO_KEY = "rookery.lessonAutoNext";
/** "Auto continue": after you solve a step or a practice puzzle, move on by itself. Remembered on this device. */
function useAutoNext() {
  const [on, setOn] = useState(() => localStorage.getItem(AUTO_KEY) === "on");
  const toggle = (v: boolean) => { setOn(v); localStorage.setItem(AUTO_KEY, v ? "on" : "off"); };
  const box = (
    <label className="check small lesson-auto" title="Go on to the next step by itself once you've found the move">
      <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />
      Auto continue
    </label>
  );
  return { on, box };
}

function StepView({ step, onNext, header, back }: { step: LessonStep; onNext: () => void; header: React.ReactNode; back: () => void }) {
  const interactive = !!step.moves;
  const [ply, setPly] = useState(0);
  const [status, setStatus] = useState<"play" | "wrong" | "done">(interactive ? "play" : "done");
  const [hint, setHint] = useState(false);
  const [rev, setRev] = useState(0);
  const [altDone, setAltDone] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const auto = useAutoNext();
  // Solved with auto continue on: move on after a moment (long enough to read the short "Well done" line).
  useEffect(() => {
    if (!interactive || status !== "done" || !auto.on) return;
    const t = window.setTimeout(onNext, 1800);
    return () => clearTimeout(t);
  }, [status, auto.on]);

  const learner = new Chess(step.fen).turn();
  const chess = useMemo(() => {
    const c = new Chess(step.fen);
    // A different (also good) move replaces the expected one at the ply where it was played.
    for (const u of (altDone ? [...step.moves!.slice(0, ply), altDone] : step.moves?.slice(0, ply)) || []) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return c;
  }, [step.fen, ply, altDone]);
  const lastUci = altDone ?? (ply > 0 ? step.moves![ply - 1] : undefined);
  const myTurn = interactive && status !== "done" && chess.turn() === learner;

  const onMove = (uci: string) => {
    if (!step.moves || status === "done") return;
    const expected = step.moves[ply];
    const t = new Chess(chess.fen());
    let m;
    try { m = t.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return; }
    const alt = ply === 0 && step.also?.includes(uci);
    if (uci !== expected && !alt && !t.isCheckmate()) {
      sound.wrong(); setStatus("wrong"); setRev((r) => r + 1); return;
    }
    playMoveSound(m.san);
    setHint(false);
    if (uci !== expected) { setAltDone(uci); setStatus("done"); sound.correct(); return; }
    const nextPly = ply + 1;
    setPly(nextPly);
    if (nextPly >= step.moves.length || t.isCheckmate()) { setStatus("done"); sound.correct(); return; }
    setStatus("play");
    timer.current = window.setTimeout(() => {
      const r = new Chess(t.fen()).move({ from: step.moves![nextPly].slice(0, 2), to: step.moves![nextPly].slice(2, 4), promotion: step.moves![nextPly][4] });
      playMoveSound(r.san);
      setPly(nextPly + 1);
    }, 500);
  };

  const shapes: DrawShape[] = [];
  if (!interactive || status === "done") {
    for (const [a, b] of step.arrows || []) shapes.push({ orig: a as Key, dest: b as Key, brush: "green" });
    for (const sq of step.squares || []) shapes.push({ orig: sq as Key, brush: "green" });
  }
  if (hint && step.moves) shapes.push({ orig: step.moves[ply].slice(0, 2) as Key, brush: "green" });
  const orientation = interactive ? sideOf(learner) : (step.side ?? "white");

  return (
    <>
      <div className="board-col">
        <Board fen={chess.fen()} orientation={orientation} turnColor={sideOf(chess.turn())}
          movableColor={myTurn ? sideOf(learner) : undefined} dests={myTurn ? dests(chess) : undefined}
          lastMove={lastUci ? [lastUci.slice(0, 2), lastUci.slice(2, 4)] : undefined} check={chess.inCheck()}
          end={chess.isCheckmate() ? { winner: chess.turn() === "w" ? "b" : "w", termination: "checkmate" } : null}
          shapes={shapes} onMove={onMove} version={rev} isPromotion={(f, t) => isPromotion(chess, f, t)} />
      </div>
      <aside className="side-panel card lesson-panel">
        {header}
        <p className="lesson-copy">{step.text}</p>
        {interactive && status !== "done" && (
          <p className={`small lesson-status ${status}`} role="status">
            {status === "wrong" ? "Not that one. Try again." : `Your move as ${learner === "w" ? "White" : "Black"}.`}
          </p>
        )}
        {interactive && status === "done" && <p className="lesson-status done" role="status"><strong>{altDone ? "That works too!" : "Well done!"}</strong> {step.done}</p>}
        <div className="row gap wrap">
          <button className="btn btn-ghost btn-sm" onClick={back}>Back</button>
          {interactive && status !== "done" && <button className="btn btn-sm" onClick={() => setHint(true)}>Hint</button>}
          <button className="btn btn-primary" onClick={onNext} disabled={status !== "done"}>Next</button>
        </div>
        {interactive && auto.box}
      </aside>
    </>
  );
}

function Practice({ lesson, onDone, next }: { lesson: Lesson; onDone: () => void; next?: Lesson }) {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [n, setN] = useState(0);
  const [solved, setSolved] = useState(0);
  const [error, setError] = useState(false);
  const state = usePuzzle(puzzle, (ok) => { if (ok) setSolved((s) => s + 1); if (puzzle) markSeen(puzzle.id); });
  const finished = n >= PRACTICE;

  const load = async () => {
    const p = await pickInRange({ min: lesson.range[0], max: lesson.range[1], theme: lesson.theme })
      ?? await pickInRange({ min: lesson.range[0] - 300, max: lesson.range[1] + 400, theme: lesson.theme });
    if (p) setPuzzle(p); else setError(true);
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (finished) onDone(); }, [finished]);

  const over = state.status === "solved" || state.status === "failed";
  const goNext = () => { setN((x) => x + 1); if (n + 1 < PRACTICE) { setPuzzle(null); void load(); } };
  const auto = useAutoNext();
  // Only after a solve: when the solution was shown, you get time to look at it.
  useEffect(() => {
    if (state.status !== "solved" || !auto.on || finished) return;
    const t = window.setTimeout(goNext, 1200);
    return () => clearTimeout(t);
  }, [state.status, auto.on, puzzle?.id]);
  return (
    <>
      <div className="board-col">{puzzle && <PuzzleBoard puzzle={puzzle} state={state} />}</div>
      <aside className="side-panel card lesson-panel">
        <div className="row between"><Link to="/lessons" className="small">← All lessons</Link><span className="small muted">Practice {Math.min(n + 1, PRACTICE)} of {PRACTICE}</span></div>
        <h1>{lesson.title}</h1>
        {finished ? (<>
          <p className="lesson-status done"><strong>Lesson complete.</strong> You solved {solved} of {PRACTICE} practice puzzles on the first try.</p>
          <div className="row gap wrap">
            <Link className="btn" to={`/puzzles`}>More puzzles</Link>
            {next ? <Link className="btn btn-primary" to={`/lessons/${next.id}`}>Next lesson: {next.title}</Link> : <Link className="btn btn-primary" to="/lessons">All lessons</Link>}
          </div>
        </>) : error ? <p className="muted">Couldn't load a practice puzzle.</p> : (<>
          <p className="lesson-copy">Now a real position from a real game, with the same idea hidden in it. {puzzle && `Find the best move for ${state.solverColor === "w" ? "White" : "Black"}.`}</p>
          <p className={`small lesson-status ${state.status === "wrong" ? "wrong" : over ? "done" : ""}`} role="status">
            {state.status === "wrong" ? "Not that one. Try again." : state.status === "solved" ? (state.clean ? "Solved!" : "Solved, but not on the first try.") : state.status === "failed" ? "That's the solution." : ""}
          </p>
          <div className="row gap wrap">
            {!over && <button className="btn btn-sm" onClick={state.useHint}>Hint</button>}
            {!over && <button className="btn btn-sm btn-ghost" onClick={state.showSolution}>Show solution</button>}
            {over && <button className="btn btn-primary" onClick={goNext}>{n + 1 < PRACTICE ? "Next puzzle" : "Finish"}</button>}
          </div>
          {auto.box}
        </>)}
      </aside>
    </>
  );
}
