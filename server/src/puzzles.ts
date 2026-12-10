// Puzzle ratings are looked up here, never taken from the client, so the puzzle
// rating (and the puzzle ranking) can't be forged by sending made-up numbers.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const ratings = new Map<string, number>();

function folder() {
  for (const p of [path.resolve(config.clientDist, "puzzles"), path.resolve("../client/public/puzzles")]) if (existsSync(p)) return p;
  return null;
}

export function loadPuzzleRatings() {
  const dir = folder();
  if (!dir) { console.warn("No puzzle files found: rated puzzles are disabled"); return; }
  for (const f of readdirSync(dir)) {
    if (!/^(r\d+|own)\.json$/.test(f)) continue;
    const rows = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as [string, string, string, number][];
    for (const r of rows) ratings.set(r[0], r[3]);
    // Keep a random sample of each rating band for Puzzle Duels (the server picks those puzzles).
    if (f !== "own.json") {
      const sample = [...rows].sort(() => Math.random() - 0.5).slice(0, 300);
      for (const r of sample) {
        const band = Math.floor(r[3] / 100) * 100;
        if (!duelPool.has(band)) duelPool.set(band, []);
        duelPool.get(band)!.push(r as unknown as DuelRow);
      }
    }
  }
  console.log(`Loaded ${ratings.size} puzzle ratings from ${dir}`);
}

export const puzzleRating = (id: string) => ratings.get(id);

type DuelRow = [string, string, string, number, string];
const duelPool = new Map<number, DuelRow[]>();
/** Puzzles for one duel: they get harder as you go, from about 500 to about 2600. */
export function duelPuzzles(count = 40) {
  const out: { id: string; fen: string; moves: string[]; rating: number; themes: string[]; source: "lichess" }[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i++) {
    const target = 500 + i * 55;
    const bands = [...duelPool.keys()].sort((a, b) => Math.abs(a + 50 - target) - Math.abs(b + 50 - target));
    for (const b of bands) {
      const list = duelPool.get(b)!.filter((r) => !used.has(r[0]));
      if (!list.length) continue;
      const r = list[Math.floor(Math.random() * list.length)];
      used.add(r[0]);
      out.push({ id: r[0], fen: r[1], moves: r[2].split(" "), rating: r[3], themes: r[4].split(" ").filter(Boolean), source: "lichess" });
      break;
    }
  }
  return out;
}
