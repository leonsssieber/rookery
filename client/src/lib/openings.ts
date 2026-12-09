// Opening names from the Lichess chess-openings dataset (CC0), keyed by position so
// transpositions are recognised. Loaded on first use (about 70 KB compressed).
import { Chess } from "chess.js";

export interface Opening { eco: string; name: string }
let data: Promise<Record<string, [string, string]>> | null = null;
export function loadOpenings() {
  if (!data) data = fetch(`${import.meta.env.BASE_URL}openings.json`).then((r) => r.json()).catch(() => ({}));
  return data;
}

const key = (fen: string) => fen.split(" ").slice(0, 3).join(" ");

/** Deepest named position reached by these moves (SAN or UCI). */
export function openingOf(table: Record<string, [string, string]>, moves: string[], maxPly = 40): Opening | null {
  const c = new Chess();
  let found: Opening | null = null;
  for (const m of moves.slice(0, maxPly)) {
    try {
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      else c.move(m);
    } catch { break; }
    const hit = table[key(c.fen())];
    if (hit) found = { eco: hit[0], name: hit[1] };
  }
  return found;
}

/** "Sicilian Defense: Najdorf Variation" -> "Sicilian Defense" */
export const family = (name: string) => name.split(":")[0].trim();

/** SAN moves from a PGN's movetext. */
export function pgnMoves(pgn: string): string[] {
  const body = pgn.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ");
  return body.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, "")).filter(Boolean);
}

/** Deepest named position among already-computed FENs (works for any start position). */
export function openingOfFens(table: Record<string, [string, string]>, fens: string[]): Opening | null {
  for (let i = Math.min(fens.length, 41) - 1; i >= 0; i--) {
    const hit = table[key(fens[i])];
    if (hit) return { eco: hit[0], name: hit[1] };
  }
  return null;
}
