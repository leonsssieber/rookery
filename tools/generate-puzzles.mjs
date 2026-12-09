// Generates ORIGINAL puzzles with Stockfish: it plays imperfect games against itself,
// finds moments where one side blunders, and keeps positions where exactly one move
// wins clearly (checked with MultiPV so the solution is unique).
//
//   node tools/generate-puzzles.mjs [count=300] [depth=14]
//
// Output: client/public/puzzles/own.json  (same format as the Lichess buckets)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const require = createRequire(path.join(root, "client/package.json"));
const { Chess } = require("chess.js");
const stockfishFactory = require("stockfish");

const TARGET = Number(process.argv[2] || 300);
const DEPTH = Number(process.argv[3] || 14);
const outFile = path.join(root, "client/public/puzzles/own.json");

// ---------- tiny UCI wrapper ----------
function createEngine() {
  return new Promise((resolve) => {
    let listener = null;
    const engine = stockfishFactory("lite-single", (line) => listener?.(line));
    const send = (cmd) => engine.processCommand(cmd);
    const waitFor = (pred) => new Promise((res) => {
      const lines = [];
      listener = (l) => { lines.push(l); if (pred(l)) { listener = null; res(lines); } };
    });
    (async () => {
      const p = waitFor((l) => l === "uciok"); send("uci"); await p;
      send("setoption name Hash value 64");
      const q = waitFor((l) => l === "readyok"); send("isready"); await q;
      resolve({
        engine,
        /** Returns [{move, score}] best first; score in centipawns from side to move (mate = ±100000 - plies). */
        async analyse(fen, { depth = DEPTH, multipv = 2 } = {}) {
          send(`setoption name MultiPV value ${multipv}`);
          send(`position fen ${fen}`);
          const p2 = waitFor((l) => l.startsWith("bestmove"));
          send(`go depth ${depth}`);
          const lines = await p2;
          const byPv = new Map();
          for (const l of lines) {
            const m = l.match(/^info .*?depth (\d+) .*?multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (\S+)/);
            if (!m) continue;
            const v = Number(m[4]);
            const score = m[3] === "cp" ? v : v > 0 ? 100000 - v : -100000 - v;
            byPv.set(Number(m[2]), { move: m[5], score, depth: Number(m[1]), mate: m[3] === "mate" ? v : null });
          }
          return [...byPv.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
        },
        quit() { try { engine.terminate?.(); } catch {} },
      });
    })();
  });
}

const WIN = 250;   // the solution must win at least this much
const GAP = 180;   // ... and be this much better than the second-best move
const isMate = (s) => Math.abs(s) > 50000;

function apply(chess, uci) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

/** Try to build a puzzle starting at `fen` (puzzle side to move). Returns solution UCI list or null. */
async function solveLine(sf, fen) {
  const chess = new Chess(fen);
  const solution = [];
  for (let step = 0; step < 4; step++) {
    if (chess.isGameOver()) break;
    const legal = chess.moves().length;
    const res = await sf.analyse(chess.fen(), { multipv: Math.min(2, legal) });
    if (!res.length) return null;
    const [best, second] = res;
    const unique = legal === 1 || !second || (best.score - second.score >= GAP) || (isMate(best.score) && best.score > 0 && !isMate(second.score));
    if (step === 0 && (best.score < WIN || !unique)) return null;
    if (step > 0 && !unique) break; // the line stops being forcing: end the puzzle on the last unique move
    solution.push(best.move);
    apply(chess, best.move);
    if (chess.isCheckmate()) return { solution, mate: true };
    // Opponent's best reply
    const reply = await sf.analyse(chess.fen(), { multipv: 1, depth: DEPTH - 2 });
    if (!reply.length) break;
    // Only continue if still clearly winning (from puzzle side's view)
    if (!isMate(best.score) && best.score < WIN + 100) break;
    solution.push(reply[0].move);
    apply(chess, reply[0].move);
  }
  // Puzzles must end with the solver's move
  if (solution.length % 2 === 0) solution.pop();
  return solution.length ? { solution, mate: false } : null;
}

function estimateRating({ solution, mate }, themes) {
  const playerMoves = Math.ceil(solution.length / 2);
  let r = 700 + (playerMoves - 1) * 320 + (mate ? 0 : 150);
  if (themes.includes("quietMove")) r += 250;
  if (themes.includes("sacrifice")) r += 200;
  return Math.max(500, Math.min(2600, Math.round(r + (Math.random() * 200 - 100))));
}

function themesFor(chessBefore, uci, result) {
  const t = [];
  const c = new Chess(chessBefore.fen());
  const m = apply(c, uci);
  if (result.mate) { const n = Math.ceil(result.solution.length / 2); t.push("mate", n <= 5 ? `mateIn${n}` : "mate"); }
  else t.push(result.solution.length > 3 ? "long" : "short", "advantage");
  if (!m.captured && !c.inCheck() && !result.mate) t.push("quietMove");
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  if (m.captured === undefined && m.piece !== "p" && c.isAttacked(m.to, c.turn())) t.push("sacrifice");
  if (m.captured && values[m.piece] > values[m.captured] + 1) t.push("sacrifice");
  const pieces = c.board().flat().filter(Boolean).length;
  t.push(pieces <= 12 ? "endgame" : c.moveNumber() < 12 ? "opening" : "middlegame");
  t.push("generated");
  return [...new Set(t)];
}

// ---------- main loop ----------
const sf = await createEngine();
const existing = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : [];
const puzzles = [...existing];
const seenFens = new Set(puzzles.map((p) => p[1]));
let games = 0;
console.log(`Generating ${TARGET} puzzles (have ${puzzles.length}) at depth ${DEPTH}...`);

while (puzzles.length < TARGET + existing.length) {
  games++;
  const chess = new Chess();
  // Random but plausible opening: 4-8 random moves among the engine's top 4
  for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
    const before = chess.fen();
    const res = await sf.analyse(before, { multipv: 4, depth: ply < 10 ? 6 : 10 });
    if (!res.length) break;
    // Imperfect play: mostly good moves, sometimes the 2nd-4th choice (these create blunders)
    const roll = Math.random();
    const pick = roll < 0.72 ? res[0] : res[Math.min(res.length - 1, 1 + Math.floor(Math.random() * 3))];
    const mistakeMade = pick !== res[0] && res[0].score - pick.score > WIN;
    const prev = new Chess(before);
    apply(chess, pick.move);
    if (mistakeMade && ply > 8 && !chess.isGameOver() && !seenFens.has(before)) {
      const result = await solveLine(sf, chess.fen());
      if (result) {
        const themes = themesFor(chess, result.solution[0], result);
        const rating = estimateRating(result, themes);
        const id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
        puzzles.push([id, before, [pick.move, ...result.solution].join(" "), rating, themes.join(" ")]);
        seenFens.add(before);
        void prev;
        if (puzzles.length % 10 === 0) {
          fs.writeFileSync(outFile, JSON.stringify(puzzles));
          console.log(`${puzzles.length} puzzles after ${games} games`);
        }
        break; // one puzzle per game keeps variety high
      }
    }
    if (Math.abs(res[0].score) > 1500) break; // game is decided
  }
}
fs.writeFileSync(outFile, JSON.stringify(puzzles));
console.log(`Done: ${puzzles.length} generated puzzles in ${outFile}`);
sf.quit();
process.exit(0);
