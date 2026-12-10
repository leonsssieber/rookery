// Stockfish 19 (lite, single-threaded WASM) running in a Web Worker.
// Stockfish is GPL-3 licensed: see /engine/COPYING.txt and the Licenses page.
import { parseCandidates, type Candidate, type WeakStyle } from "./botmove";

export interface EngineLine { multipv: number; depth: number; cp: number | null; mate: number | null; pv: string[] }

export interface BotLevel {
  level: number;
  name: string;
  elo: number;
  // How the engine is limited at this level (one of these):
  style?: WeakStyle;   // weak levels: every move scored at a fixed depth, then a weighted pick (lib/botmove.ts)
  limitElo?: number;   // UCI_LimitStrength + UCI_Elo (Stockfish supports 1320–3190)
  skill?: number;      // Stockfish "Skill Level" 0–20 (full strength)
  movetime: number;    // thinking time for the levels without a style
}

// Ratings measured with tools/calibrate-bots.mjs (see the note there on what they mean).
export const BOT_LEVELS: BotLevel[] = [
  { level: 1, name: "Pawn", elo: 400, style: { depth: 6, temperature: 290 }, movetime: 0 },
  { level: 2, name: "Scout", elo: 600, style: { depth: 6, temperature: 225 }, movetime: 0 },
  { level: 3, name: "Squire", elo: 800, style: { depth: 6, temperature: 165 }, movetime: 0 },
  { level: 4, name: "Knight", elo: 1000, style: { depth: 6, temperature: 136 }, movetime: 0 },
  { level: 5, name: "Bishop", elo: 1200, style: { depth: 6, temperature: 107 }, movetime: 0 },
  { level: 6, name: "Rook", elo: 1400, limitElo: 1400, movetime: 500 },
  { level: 7, name: "Castle", elo: 1700, limitElo: 1700, movetime: 600 },
  { level: 8, name: "Queen", elo: 2000, limitElo: 2000, movetime: 800 },
  { level: 9, name: "Master", elo: 2400, limitElo: 2400, movetime: 1000 },
  { level: 10, name: "Grandmaster", elo: 2800, limitElo: 2800, movetime: 1200 },
  { level: 11, name: "Full strength", elo: 3200, skill: 20, movetime: 2000 },
];

export class Engine {
  private worker: Worker;
  private listeners = new Set<(line: string) => void>();
  private ready: Promise<void>;
  private busy: Promise<unknown> = Promise.resolve();

  constructor() {
    this.worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`);
    this.worker.onmessage = (e) => { const line = String(e.data); for (const l of this.listeners) l(line); };
    this.ready = (async () => {
      await this.cmdUntil("uci", (l) => l === "uciok");
      this.send("setoption name Hash value 32");
      await this.cmdUntil("isready", (l) => l === "readyok");
    })();
  }

  send(cmd: string) { this.worker.postMessage(cmd); }

  private cmdUntil(cmd: string, done: (l: string) => boolean, onLine?: (l: string) => void): Promise<string[]> {
    return new Promise((resolve) => {
      const lines: string[] = [];
      const fn = (l: string) => { lines.push(l); onLine?.(l); if (done(l)) { this.listeners.delete(fn); resolve(lines); } };
      this.listeners.add(fn);
      this.send(cmd);
    });
  }

  /** Runs jobs one after another so outputs never mix. */
  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    const p = this.busy.then(job, job);
    this.busy = p.catch(() => undefined);
    return p;
  }

  async configure(level: BotLevel) {
    await this.ready;
    if (level.limitElo) {
      this.send("setoption name UCI_LimitStrength value true");
      this.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, level.limitElo))}`);
      this.send("setoption name Skill Level value 20");
    } else {
      this.send("setoption name UCI_LimitStrength value false");
      this.send(`setoption name Skill Level value ${level.skill ?? 20}`);
    }
    this.send("setoption name MultiPV value 1");
  }

  /** Every legal move with its score, searched to a fixed depth at full strength (for the weak levels). */
  candidates(fen: string, depth: number): Promise<Candidate[]> {
    return this.exclusive(async () => {
      await this.ready;
      this.send("setoption name UCI_LimitStrength value false");
      this.send("setoption name Skill Level value 20");
      this.send("setoption name MultiPV value 256");
      this.send("ucinewgame");
      this.send(`position fen ${fen}`);
      const lines = await this.cmdUntil(`go depth ${depth}`, (l) => l.startsWith("bestmove"));
      this.send("setoption name MultiPV value 1");
      const cands = parseCandidates(lines, depth);
      const best = lines[lines.length - 1].split(" ")[1];
      return cands.length ? cands : best && best !== "(none)" ? [{ move: best, cp: 0 }] : [];
    });
  }

  bestMove(fen: string, level: BotLevel): Promise<string> {
    return this.exclusive(async () => {
      await this.configure(level);
      this.send("ucinewgame");
      this.send(`position fen ${fen}`);
      const go = `go movetime ${level.movetime}`;
      const lines = await this.cmdUntil(go, (l) => l.startsWith("bestmove"));
      return lines[lines.length - 1].split(" ")[1];
    });
  }

  /** Streams analysis; call stop() to end. onUpdate gets the latest line for each MultiPV slot. */
  analyse(fen: string, opts: { multipv?: number; depth?: number }, onUpdate: (lines: EngineLine[], depth: number) => void): Promise<EngineLine[]> {
    return this.exclusive(async () => {
      await this.ready;
      this.send("setoption name UCI_LimitStrength value false");
      this.send("setoption name Skill Level value 20");
      this.send(`setoption name MultiPV value ${opts.multipv ?? 3}`);
      this.send(`position fen ${fen}`);
      const blackToMove = fen.split(" ")[1] === "b";
      const slots = new Map<number, EngineLine>();
      await this.cmdUntil(`go depth ${opts.depth ?? 20}`, (l) => l.startsWith("bestmove"), (l) => {
        const m = l.match(/^info .*?depth (\d+) .*?multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (.+)$/);
        if (!m || l.includes("lowerbound") || l.includes("upperbound")) return;
        let v = Number(m[4]);
        if (blackToMove) v = -v; // always report from White's point of view
        slots.set(Number(m[2]), { multipv: Number(m[2]), depth: Number(m[1]), cp: m[3] === "cp" ? v : null, mate: m[3] === "mate" ? v : null, pv: m[5].split(" ") });
        onUpdate([...slots.values()].sort((a, b) => a.multipv - b.multipv), Number(m[1]));
      });
      return [...slots.values()].sort((a, b) => a.multipv - b.multipv);
    });
  }

  stop() { this.send("stop"); }
  destroy() { try { this.send("quit"); } catch { /* */ } this.worker.terminate(); }
}

export function formatEval(l: Pick<EngineLine, "cp" | "mate"> | undefined) {
  if (!l) return "…";
  if (l.mate !== null) return `${l.mate > 0 ? "" : "-"}M${Math.abs(l.mate)}`;
  const v = (l.cp ?? 0) / 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
}

/** 0..1 share of the eval bar for White */
export function evalToBar(l: Pick<EngineLine, "cp" | "mate"> | undefined) {
  if (!l) return 0.5;
  if (l.mate !== null) return l.mate > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-(l.cp ?? 0) / 400));
}
