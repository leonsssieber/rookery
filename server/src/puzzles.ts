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
  }
  console.log(`Loaded ${ratings.size} puzzle ratings from ${dir}`);
}

export const puzzleRating = (id: string) => ratings.get(id);
