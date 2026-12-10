// Checks every lesson position with chess.js and Stockfish:
//  - each FEN is legal and each listed move is legal,
//  - each learner move (and each "also" move) is as good as Stockfish's best move,
//  - no other move is just as good (otherwise it must be listed under "also"),
//  - a mating answer is checked directly (the lesson page accepts any other mate as well).
// Run from the repo root:  npx --prefix client tsx tools/check-lessons.mjs
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { Chess } = await import(pathToFileURL(path.join(root, "client/node_modules/chess.js/dist/esm/chess.js")).href);
const { LESSONS } = await import(pathToFileURL(path.join(root, "client/src/lib/lessons.ts")).href);
const SF = path.join(root, "client/node_modules/stockfish/bin/stockfish-19-lite-single.js");

// The WASM build sometimes dies on positions with very little material: restart it when that happens.
let sf, buf = "", waiting = null, quitting = false;
const send = (s) => { try { sf.stdin.write(s + "\n"); } catch { /* restarting */ } };
function start() {
  sf = spawn(process.execPath, [SF]);
  sf.stdout.on("data", (d) => {
    buf += d;
    if (waiting && /bestmove \S+/.test(buf)) { const out = buf; buf = ""; const w = waiting; waiting = null; w(out); }
  });
  sf.stderr.on("data", () => {});
  sf.stdin.on("error", () => {});
  sf.on("exit", () => {
    if (quitting) return;
    buf = "";
    if (waiting) { const w = waiting; waiting = null; w(""); }
    start();
  });
  send("uci"); send("setoption name MultiPV value 4"); send("isready");
}
function analyse(fen, depth = 16) {
  return new Promise((res) => {
    waiting = (out) => {
      const lines = {};
      for (const l of out.split("\n")) {
        const m = l.match(/ multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
        if (m) lines[m[1]] = { move: m[4], score: m[2] === "mate" ? (Number(m[3]) > 0 ? 100000 - Number(m[3]) : -100000 - Number(m[3])) : Number(m[3]) };
      }
      res(Object.values(lines));
    };
    setTimeout(() => { if (waiting) send("stop"); }, 25000);
    send(`position fen ${fen}`);
    send(`go depth ${depth}`);
  });
}
start();

const uciOf = (m) => m.from + m.to + (m.promotion || "");
let problems = 0;
const bad = (msg) => { problems++; console.log("  ✗ " + msg); };
for (const lesson of LESSONS) {
  console.log(lesson.id);
  for (const [i, step] of lesson.steps.entries()) {
    let c;
    try { c = new Chess(step.fen); } catch (e) { bad(`step ${i}: bad FEN (${e.message})`); continue; }
    if (!step.moves) continue;
    let ok = true;
    for (const [k, mv] of step.moves.entries()) {
      if (k % 2 === 0) {
        const accepted = new Set([mv, ...(k === 0 ? step.also || [] : [])]);
        const mates = c.moves({ verbose: true }).filter((m) => { const t = new Chess(c.fen()); t.move(m); return t.isCheckmate(); }).map(uciOf);
        if (mates.includes(mv)) {
          // Fine: the lesson page accepts every mating move, at any point in the line.
          if (mates.length > accepted.size) console.log(`    (other mates accepted too: ${mates.filter((m) => !accepted.has(m)).join(" ")})`);
        } else {
          const lines = await analyse(c.fen());
          if (!lines.length) { bad(`step ${i} ply ${k}: Stockfish could not analyse this position`); ok = false; break; }
          const best = lines[0];
          const score = (m) => lines.find((l) => l.move === m)?.score;
          for (const m of accepted) {
            const s = score(m);
            if (s === undefined || best.score - s > 60) bad(`step ${i} ply ${k}: ${m} is not best (best ${best.move} ${best.score}, ${m} ${s ?? "not in top 4"})`);
          }
          const rival = lines.find((l) => !accepted.has(l.move) && (best.score >= 90000 ? l.score === best.score : best.score - l.score <= 30));
          if (rival) bad(`step ${i} ply ${k}: ${rival.move} is just as good (${rival.score} vs ${best.score})`);
        }
      }
      try { c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] }); } catch { bad(`step ${i}: illegal move ${mv}`); ok = false; break; }
    }
    if (!ok) continue;
    console.log(`  step ${i}: ${step.moves.join(" ")}${c.isCheckmate() ? " (checkmate)" : ""}`);
    if (/checkmate/i.test(step.done || "") && !c.isCheckmate() && !/next/i.test(step.done || "")) bad(`step ${i}: text says checkmate but the line doesn't end in mate`);
  }
}
quitting = true;
send("quit");
console.log(problems ? `\n${problems} problem(s)` : "\nAll lessons check out");
process.exit(problems ? 1 : 0);
