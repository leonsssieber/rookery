// How the weaker computer levels choose a move. Shared by the app (lib/engine.ts) and the
// calibration script (tools/calibrate-bots.mjs), so the levels that were measured are the ones you play.
//
// The engine scores every legal move at a fixed depth (the same on a phone as on a fast PC).
// The bot then picks a move at random, weighted by how much worse it is than the best one:
// weight = exp(-loss / temperature). A low temperature almost always plays the best move;
// a high one often makes small mistakes and now and then a big one, like a beginner,
// instead of the fully random moves the old levels played.

export interface Candidate { move: string; cp: number } // score for the side to move, in centipawns
export interface WeakStyle { depth: number; temperature: number }

/** One score per move: mates count as huge, sooner mates as bigger. */
export const scoreOf = (cp: number | null, mate: number | null) =>
  mate !== null ? (mate > 0 ? 10_000 - mate * 10 : -10_000 - mate * 10) : (cp ?? 0);

const MAX_LOSS = 1500; // a lost queen and a lost game weigh about the same to a beginner

export function pickMove(cands: Candidate[], style: WeakStyle, rand: () => number = Math.random): { move: string; loss: number } {
  if (!cands.length) throw new Error("no moves");
  const best = Math.max(...cands.map((c) => c.cp));
  const weights = cands.map((c) => Math.exp(-Math.min(MAX_LOSS, best - c.cp) / style.temperature));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) return { move: cands[i].move, loss: best - cands[i].cp };
  }
  const last = cands[cands.length - 1];
  return { move: last.move, loss: best - last.cp };
}

/** Reads the final score of each move from Stockfish's MultiPV output for one search. */
export function parseCandidates(lines: string[], depth: number): Candidate[] {
  const byPv = new Map<number, Candidate>();
  for (const l of lines) {
    const m = l.match(/^info .*?\bdepth (\d+) .*?\bmultipv (\d+) .*?\bscore (cp|mate) (-?\d+).*? pv (\S+)/);
    if (!m || Number(m[1]) !== depth) continue;
    if (/\b(lowerbound|upperbound)\b/.test(l)) continue;
    const v = Number(m[4]);
    byPv.set(Number(m[2]), { move: m[5], cp: scoreOf(m[3] === "cp" ? v : null, m[3] === "mate" ? v : null) });
  }
  return [...byPv.values()];
}
