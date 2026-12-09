// Game review: classify every move by how much winning chance it gave away.
// "Best" only when the move is the engine's own choice; the rest by expected-points loss.

export type MoveClass = "best" | "excellent" | "good" | "inaccuracy" | "mistake" | "blunder" | "forced";

export interface ReviewedMove {
  cls: MoveClass;
  loss: number;        // lost winning chance in percentage points (0–100)
  bestUci: string | null;
  bestSan: string | null;
  evalAfter: number;   // centipawns, White's view (±10000 = mate)
}

export const CLASS_LABEL: Record<MoveClass, string> = {
  best: "Best", excellent: "Excellent", good: "Good", inaccuracy: "Inaccuracy", mistake: "Mistake", blunder: "Blunder", forced: "Forced",
};
/** "Nf6 is a blunder", "e4 is the best move" … */
export const CLASS_PHRASE: Record<MoveClass, string> = {
  best: "is the best move", excellent: "is excellent", good: "is good", inaccuracy: "is an inaccuracy", mistake: "is a mistake", blunder: "is a blunder", forced: "was the only move",
};
export const CLASS_ORDER: MoveClass[] = ["best", "excellent", "good", "inaccuracy", "mistake", "blunder", "forced"];
export const CLASS_COLOR: Record<MoveClass, string> = {
  best: "#3fa66b", excellent: "#62b56f", good: "#8ea883", inaccuracy: "#e2b33c", mistake: "#e8863a", blunder: "#d9473b", forced: "#8b96a5",
};
const CLASS_GLYPH: Record<MoveClass, string> = { best: "", excellent: "!", good: "", inaccuracy: "?!", mistake: "?", blunder: "??", forced: "" };

export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

export function classify(loss: number, isBest: boolean, forced: boolean): MoveClass {
  if (forced) return "forced";
  if (isBest) return "best";
  if (loss < 2) return "excellent";
  if (loss < 5) return "good";
  if (loss < 10) return "inaccuracy";
  if (loss < 20) return "mistake";
  return "blunder";
}

/** Same accuracy curve the review summary uses: 100 for no loss, falling steeply for big losses. */
export const moveAccuracy = (loss: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** Inner drawing of a badge on a 24×24 grid (white on the class colour). */
function glyph(cls: MoveClass, cx: number, cy: number, s: number) {
  const k = s / 24;
  const t = (x: number, y: number) => `${(cx + (x - 12) * k).toFixed(2)} ${(cy + (y - 12) * k).toFixed(2)}`;
  if (cls === "best") return `<path d="M${t(12, 4.5)} L${t(14.2, 9.4)} L${t(19.4, 9.8)} L${t(15.4, 13.2)} L${t(16.7, 18.4)} L${t(12, 15.6)} L${t(7.3, 18.4)} L${t(8.6, 13.2)} L${t(4.6, 9.8)} L${t(9.8, 9.4)}Z" fill="#fff"/>`;
  if (cls === "good") return `<path d="M${t(7, 12.5)} L${t(10.5, 16)} L${t(17, 8.5)}" fill="none" stroke="#fff" stroke-width="${(2.8 * k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (cls === "forced") return `<path d="M${t(6.5, 12)} L${t(16, 12)} M${t(12.5, 8)} L${t(16.5, 12)} L${t(12.5, 16)}" fill="none" stroke="#fff" stroke-width="${(2.6 * k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const g = CLASS_GLYPH[cls];
  return `<text x="${cx}" y="${cy + s * 0.2}" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="900" font-size="${(g.length > 1 ? 12.5 : 14.5) * k}" fill="#fff">${g}</text>`;
}

/** Badge for the top-right corner of a board square (Chessground customSvg, 100×100 viewBox). */
export function squareBadge(cls: MoveClass) {
  return `<g><circle cx="80" cy="20" r="16" fill="${CLASS_COLOR[cls]}" stroke="#fff" stroke-width="3"/>${glyph(cls, 80, 20, 26)}</g>`;
}

/** Small inline badge (for the move list and summary). */
export function badgeSvg(cls: MoveClass, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="${CLASS_COLOR[cls]}"/>${glyph(cls, 12, 12, 20)}</svg>`;
}
