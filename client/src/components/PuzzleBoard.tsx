import { Chess } from "chess.js";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useMemo, useRef, useState } from "react";
import { dests, isPromotion, sideOf, uciOf } from "../lib/chess";
import type { Puzzle } from "../lib/puzzles";
import { playMoveSound, sound } from "../lib/sound";
import { Board } from "./Board";

const NO_MOVES: string[] = [];

export type PuzzleStatus = "playing" | "wrong" | "solved" | "failed";

/**
 * Solving logic. The first move of the puzzle is the opponent's (played automatically).
 * A different move that also gives checkmate is accepted, like on most sites.
 */
export function usePuzzle(puzzle: Puzzle | null, onFirstResult: (solved: boolean) => void) {
  // Moves are stored together with the puzzle they belong to, so a new puzzle never
  // replays the previous puzzle's moves (that would be an illegal-move crash).
  const [moveState, setMoveState] = useState<{ id: string | null; list: string[] }>({ id: null, list: [] });
  const pidRef = useRef<string | null>(null);
  pidRef.current = puzzle?.id ?? null;
  const uci = moveState.id === puzzle?.id ? moveState.list : NO_MOVES;
  const setUci = (list: string[]) => setMoveState({ id: pidRef.current, list });
  const [status, setStatus] = useState<PuzzleStatus>("playing");
  const [hint, setHint] = useState(false);
  const [rev, setRev] = useState(0);
  const failed = useRef(false);
  const reported = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    setStatus("playing"); setHint(false);
    failed.current = false; reported.current = false;
    if (!puzzle) return;
    const id = puzzle.id;
    timer.current = window.setTimeout(() => setMoveState({ id, list: [puzzle.moves[0]] }), 550);
    return () => clearTimeout(timer.current);
  }, [puzzle?.id]);

  const chess = useMemo(() => {
    const c = new Chess(puzzle?.fen);
    try {
      for (const u of uci) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch { /* stale moves from a timer of an earlier puzzle: ignore */ }
    return c;
  }, [puzzle?.id, uci.join(",")]);

  useEffect(() => {
    const h = chess.history();
    if (h.length) playMoveSound(h[h.length - 1]);
  }, [uci.length]);

  const report = (solved: boolean) => {
    if (reported.current) return;
    reported.current = true;
    onFirstResult(solved);
  };

  const play = (move: string) => {
    if (!puzzle || status === "solved") return;
    const step = uci.length;
    const expected = puzzle.moves[step];
    const test = new Chess(chess.fen());
    let m;
    try { m = test.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }); } catch { return; }
    const ok = uciOf(m) === expected || test.isCheckmate();
    if (!ok) {
      sound.wrong();
      setStatus("wrong");
      if (!failed.current) { failed.current = true; report(false); }
      setRev((r) => r + 1); // snap the board back to the position before the wrong move
      return;
    }
    const next = [...uci, uciOf(m)];
    setHint(false);
    if (next.length >= puzzle.moves.length || test.isCheckmate()) {
      setUci(next);
      setStatus(failed.current ? "failed" : "solved");
      sound.correct();
      report(!failed.current);
      return;
    }
    setUci(next);
    setStatus("playing");
    const pid = puzzle.id;
    timer.current = window.setTimeout(() => setMoveState({ id: pid, list: [...next, puzzle.moves[next.length]] }), 380);
  };

  const showSolution = () => {
    if (!puzzle) return;
    if (!failed.current) { failed.current = true; report(false); }
    const rest = puzzle.moves.slice(uci.length);
    let i = 0;
    const acc = [...uci];
    const pid = puzzle.id;
    const stepFn = () => {
      if (pidRef.current !== pid) return; // user moved on to another puzzle
      if (i >= rest.length) { setStatus("failed"); return; }
      acc.push(rest[i++]);
      setMoveState({ id: pid, list: [...acc] });
      timer.current = window.setTimeout(stepFn, 650);
    };
    stepFn();
  };

  const useHint = () => {
    if (!failed.current) { failed.current = true; report(false); }
    setHint(true);
  };

  const solverColor: "w" | "b" = puzzle ? (new Chess(puzzle.fen).turn() === "w" ? "b" : "w") : "w";
  return { chess, uci, status, play, showSolution, useHint, hint, solverColor, setStatus, rev };
}

export function PuzzleBoard({ puzzle, state }: { puzzle: Puzzle; state: ReturnType<typeof usePuzzle> }) {
  const { chess, uci, status, play, hint, solverColor, rev } = state;
  const last = uci[uci.length - 1];
  const myTurn = chess.turn() === solverColor && status !== "solved" && status !== "failed" && uci.length > 0;
  const expected = puzzle.moves[uci.length];
  const shapes: DrawShape[] = hint && expected ? [{ orig: expected.slice(0, 2) as Key, brush: "green" }] : [];
  return (
    <Board
      fen={chess.fen()}
      orientation={sideOf(solverColor)}
      turnColor={sideOf(chess.turn())}
      movableColor={myTurn ? sideOf(solverColor) : undefined}
      dests={myTurn ? dests(chess) : undefined}
      lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined}
      check={chess.inCheck()}
      shapes={shapes}
      onMove={play}
      version={rev}
      isPromotion={(f, t) => isPromotion(chess, f, t)}
    />
  );
}
