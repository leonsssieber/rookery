// Measures how strong each computer level plays by playing them against each other and against
// Stockfish's own strength limit (UCI_Elo, which Stockfish calibrates against other engines).
//
//   npx --prefix client tsx tools/calibrate-bots.mjs --pairs L1:L2,L2:L3 --games 160 --procs 14
//
// Players: "L3" is computer level 3 exactly as the app plays it (lib/engine.ts + lib/botmove.ts),
// "S6-90" is a weak-level style (depth 6, temperature 90), "E1320" is Stockfish limited to UCI_Elo 1320 (its lowest setting) at 0.5 s a move.
// Each pair plays every opening below with both colours. Results go to tools/calibration-results.json.
//
// What the numbers mean: differences between neighbours are measured; the absolute scale hangs on
// Stockfish's 1320, which is an engine-list rating, not a chess.com rating. Treat labels as rough.
//
// Results behind the current labels (December 2026, 96–128 games a pair):
//   L5 vs E1320  -58  -> level 5 ~1260      L4 vs L5 -221 -> level 4 ~1040
//   L3 vs L4    -202  -> level 3 ~840       L2 vs L3 -221 -> level 2 ~620
//   L1 vs L2    -156  -> level 1 ~460
//   L5 vs L6 -206, L6 vs L7 -411, L7 vs L8 -218 (64 games each): levels 6–8 land near 1340, 1750, 1970.
// Blunders (moves losing 3+ pawns) per 100 moves: level 1 ~26, 2 ~20, 3 ~13, 4 ~8, 5 ~5.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELF = fileURLToPath(import.meta.url);
const SF = path.join(root, "client/node_modules/stockfish/bin/stockfish-19-lite-single.js");
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]?.startsWith("--") ? true : all[i + 1] ?? true]] : acc), []));

const OPENINGS = [
  "e4 e5 Nf3 Nc6 Bb5 a6", "e4 e5 Nf3 Nc6 Bc4 Bc5", "e4 c5 Nf3 d6 d4 cxd4", "e4 c5 Nc3 Nc6 g3 g6",
  "e4 e6 d4 d5 Nc3 Nf6", "e4 c6 d4 d5 e5 Bf5", "d4 d5 c4 e6 Nc3 Nf6", "d4 d5 c4 c6 Nf3 Nf6",
  "d4 Nf6 c4 g6 Nc3 Bg7", "d4 Nf6 c4 e6 Nf3 b6", "c4 e5 Nc3 Nf6 Nf3 Nc6", "Nf3 d5 g3 Nf6 Bg2 e6",
  "e4 d5 exd5 Qxd5 Nc3 Qa5", "e4 e5 Nf3 d6 d4 exd4", "d4 f5 g3 Nf6 Bg2 e6", "e4 g6 d4 Bg7 Nc3 d6",
];

// ---------------- worker: plays games for one pair and prints one JSON line per game ----------------
async function worker() {
  const { Chess } = await import(pathToFileURL(path.join(root, "client/node_modules/chess.js/dist/esm/chess.js")).href);
  const { BOT_LEVELS } = await import(pathToFileURL(path.join(root, "client/src/lib/engine.ts")).href);
  const { pickMove, parseCandidates } = await import(pathToFileURL(path.join(root, "client/src/lib/botmove.ts")).href);
  // "S6-90" = a weak-level style with depth 6 and temperature 90 (for tuning before it becomes a level).
  const player = (spec) => spec[0] === "L" ? BOT_LEVELS[Number(spec.slice(1)) - 1]
    : spec[0] === "S" ? { style: { depth: Number(spec.slice(1).split("-")[0]), temperature: Number(spec.split("-")[1]) } }
    : { limitElo: Number(spec.slice(1)), movetime: 500 };

  let sf, buf = "", waiting = null;
  const send = (s) => { try { sf.stdin.write(s + "\n"); } catch { /* dead */ } };
  function startSf() {
    sf = spawn(process.execPath, [SF]);
    buf = "";
    sf.stdout.on("data", (d) => {
      buf += d;
      const i = buf.indexOf("bestmove");
      if (waiting && i >= 0 && buf.indexOf("\n", i) >= 0) { const out = buf; buf = ""; const w = waiting; waiting = null; w.resolve(out.split("\n")); }
    });
    sf.stderr.on("data", () => {});
    sf.stdin.on("error", () => {});
    sf.on("exit", () => { if (waiting) { const w = waiting; waiting = null; w.reject(new Error("engine crashed")); } sf = null; });
    send("uci"); send("setoption name Hash value 32"); send("isready");
  }
  const search = (cmds) => new Promise((resolve, reject) => {
    if (!sf) startSf();
    waiting = { resolve, reject };
    const t = setTimeout(() => send("stop"), 30_000);
    const done = (fn) => (v) => { clearTimeout(t); fn(v); };
    waiting = { resolve: done(resolve), reject: done(reject) };
    for (const c of cmds) send(c);
  });

  async function moveFor(p, fen, stats) {
    if (p.style) {
      const lines = await search(["setoption name UCI_LimitStrength value false", "setoption name Skill Level value 20", "setoption name MultiPV value 256", "ucinewgame", `position fen ${fen}`, `go depth ${p.style.depth}`]);
      const cands = parseCandidates(lines, p.style.depth);
      if (!cands.length) return lines.find((l) => l.startsWith("bestmove"))?.split(" ")[1];
      const { move, loss } = pickMove(cands, p.style);
      stats.moves++; stats.loss += Math.min(loss, 1500); if (loss >= 300) stats.blunders++;
      return move;
    }
    const opts = p.limitElo
      ? ["setoption name UCI_LimitStrength value true", `setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, p.limitElo))}`, "setoption name Skill Level value 20"]
      : ["setoption name UCI_LimitStrength value false", `setoption name Skill Level value ${p.skill ?? 20}`];
    const lines = await search([...opts, "setoption name MultiPV value 1", "ucinewgame", `position fen ${fen}`, `go movetime ${p.movetime}`]);
    return lines.find((l) => l.startsWith("bestmove"))?.split(" ")[1];
  }

  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const material = (c) => { let d = 0; for (const row of c.board()) for (const sq of row) if (sq) d += (sq.color === "w" ? 1 : -1) * VAL[sq.type]; return d; };

  const [A, B] = [args.a, args.b];
  const pa = player(A), pb = player(B);
  const games = Number(args.games), offset = Number(args.offset || 0);
  for (let g = 0; g < games; g++) {
    const k = offset + g;
    const opening = OPENINGS[Math.floor(k / 2) % OPENINGS.length];
    const aWhite = k % 2 === 0;
    const c = new Chess();
    for (const san of opening.split(" ")) c.move(san);
    const stats = { [A]: { moves: 0, loss: 0, blunders: 0 }, [B]: { moves: 0, loss: 0, blunders: 0 } };
    let result = null, how = "", lead = 0, leadSide = 0;
    try {
      while (!result) {
        if (c.isGameOver()) {
          result = c.isCheckmate() ? (c.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2"; how = c.isCheckmate() ? "mate" : "draw"; break;
        }
        // Clearly decided (a rook up or more for 6 plies): score it, as a person would convert it.
        const m = material(c);
        const side = m >= 5 ? 1 : m <= -5 ? -1 : 0;
        if (side && side === leadSide) lead++; else { leadSide = side; lead = side ? 1 : 0; }
        if (lead >= 6) { result = side > 0 ? "1-0" : "0-1"; how = "material"; break; }
        if (c.history().length >= 240) { result = m >= 3 ? "1-0" : m <= -3 ? "0-1" : "1/2-1/2"; how = "move cap"; break; }
        const whiteToMove = c.turn() === "w";
        const spec = whiteToMove === aWhite ? A : B;
        const mv = await moveFor(spec === A ? pa : pb, c.fen(), stats[spec]);
        if (!mv || mv === "(none)") throw new Error("no move");
        c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] });
      }
      const scoreA = result === "1/2-1/2" ? 0.5 : (result === "1-0") === aWhite ? 1 : 0;
      process.stdout.write(JSON.stringify({ a: A, b: B, aWhite, result, how, scoreA, plies: c.history().length, stats }) + "\n");
    } catch (e) {
      process.stdout.write(JSON.stringify({ a: A, b: B, void: true, reason: String(e.message || e) }) + "\n");
      if (sf) sf.kill();
      sf = null;
    }
  }
  if (sf) sf.kill();
}

// ---------------- main: runs workers in parallel and sums up ----------------
const elo = (s) => (s <= 0 ? -Infinity : s >= 1 ? Infinity : -400 * Math.log10(1 / s - 1));
async function main() {
  const pairs = String(args.pairs).split(",").map((p) => p.split(":"));
  const games = Number(args.games || 32), procs = Number(args.procs || 8);
  const out = path.join(root, "tools", args.out || "calibration-results.jsonl");
  if (!args.append) fs.writeFileSync(out, "");
  const jobs = [];
  for (const [a, b] of pairs) {
    const per = Math.ceil(games / Math.ceil(procs / pairs.length));
    for (let off = 0; off < games; off += per) jobs.push({ a, b, offset: off, games: Math.min(per, games - off) });
  }
  let running = 0, done = 0;
  await new Promise((resolve) => {
    const next = () => {
      while (running < procs && jobs.length) {
        const j = jobs.shift();
        running++;
        const p = spawn(process.execPath, [...process.execArgv, SELF, "--worker", "--a", j.a, "--b", j.b, "--games", String(j.games), "--offset", String(j.offset)], { stdio: ["ignore", "pipe", "inherit"] });
        let rest = "";
        p.stdout.on("data", (d) => {
          rest += d; const lines = rest.split("\n"); rest = lines.pop();
          for (const l of lines) if (l.trim()) { fs.appendFileSync(out, l + "\n"); done++; if (done % 20 === 0) console.log(`${done} games`); }
        });
        p.on("exit", () => { running--; if (!jobs.length && !running) resolve(); else next(); });
      }
    };
    next();
  });
  summary(out);
}

function summary(file) {
  const rows = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const by = new Map();
  const st = new Map();
  for (const r of rows) {
    const k = `${r.a}:${r.b}`;
    if (!by.has(k)) by.set(k, { n: 0, s: 0, voids: 0, w: 0, d: 0, l: 0, aWhiteS: 0, aWhiteN: 0, how: {} });
    const x = by.get(k);
    if (r.void) { x.voids++; continue; }
    x.n++; x.s += r.scoreA; x[r.scoreA === 1 ? "w" : r.scoreA === 0 ? "l" : "d"]++;
    if (r.aWhite) { x.aWhiteS += r.scoreA; x.aWhiteN++; }
    x.how[r.how] = (x.how[r.how] || 0) + 1;
    for (const [p, v] of Object.entries(r.stats)) {
      if (!st.has(p)) st.set(p, { moves: 0, loss: 0, blunders: 0 });
      const t = st.get(p); t.moves += v.moves; t.loss += v.loss; t.blunders += v.blunders;
    }
  }
  console.log("\npair          games  +  =  -   score   Elo diff (95%)        A as white  voids  endings");
  for (const [k, x] of by) {
    const s = x.s / Math.max(1, x.n), se = Math.sqrt(Math.max(0.0001, s * (1 - s)) / Math.max(1, x.n));
    const lo = elo(Math.max(0.001, s - 1.96 * se)), hi = elo(Math.min(0.999, s + 1.96 * se));
    console.log(`${k.padEnd(13)} ${String(x.n).padStart(5)} ${x.w} ${x.d} ${x.l}  ${(100 * s).toFixed(0).padStart(4)}%   ${elo(s).toFixed(0).padStart(5)} (${lo.toFixed(0)}..${hi.toFixed(0)})   ${(100 * x.aWhiteS / Math.max(1, x.aWhiteN)).toFixed(0)}%   ${x.voids}   ${JSON.stringify(x.how)}`);
  }
  console.log("\nplayer   avg loss (cp)   blunders (>=300cp) per 100 moves");
  for (const [p, t] of [...st].sort()) if (t.moves) console.log(`${p.padEnd(8)} ${(t.loss / t.moves).toFixed(0).padStart(8)}        ${(100 * t.blunders / t.moves).toFixed(1)}`);
}

if (args.worker) await worker();
else if (args.summary) summary(path.join(root, "tools", args.summary));
else await main();
