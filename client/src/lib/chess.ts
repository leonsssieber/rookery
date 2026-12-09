import { Chess, SQUARES, type Square } from "chess.js";
import type { Key } from "chessground/types";

export type Side = "white" | "black";
export const sideOf = (c: "w" | "b"): Side => (c === "w" ? "white" : "black");

export function dests(chess: Chess): Map<Key, Key[]> {
  const d = new Map<Key, Key[]>();
  for (const s of SQUARES) {
    const ms = chess.moves({ square: s as Square, verbose: true });
    if (ms.length) d.set(s as Key, ms.map((m) => m.to as Key));
  }
  return d;
}

export function isPromotion(chess: Chess, from: string, to: string) {
  const p = chess.get(from as Square);
  return !!p && p.type === "p" && (to[1] === "8" || to[1] === "1");
}

/** Replay a list of UCI moves from a FEN, returning the chess instance and SAN list. */
export function replay(uci: string[], fen?: string) {
  const c = new Chess(fen);
  const san: string[] = [];
  for (const u of uci) {
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    san.push(m.san);
  }
  return { chess: c, san };
}

export function uciOf(m: { from: string; to: string; promotion?: string }) {
  return m.from + m.to + (m.promotion || "");
}

export function formatClock(ms: number) {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return `${Math.floor(s)}.${Math.floor((s * 10) % 10)}`;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function tcLabel(tc: { initial: number; increment: number }) {
  const min = tc.initial / 60;
  return `${Number.isInteger(min) ? min : min.toFixed(1)}${tc.increment ? ` | ${tc.increment}` : " min"}`;
}

export function categoryLabel(initial: number, increment: number) {
  const est = initial + 40 * increment;
  return est < 180 ? "Bullet" : est < 600 ? "Blitz" : est < 1800 ? "Rapid" : "Classical";
}

/** Build PGN text from SAN moves with headers */
export function buildPgn(headers: Record<string, string>, san: string[], result = "*") {
  const h = Object.entries({ ...headers, Result: result }).map(([k, v]) => `[${k} "${v}"]`).join("\n");
  let body = "";
  san.forEach((m, i) => { if (i % 2 === 0) body += `${i / 2 + 1}. `; body += m + " "; });
  return `${h}\n\n${body}${result}`;
}
