// End-of-game badges on the kings' squares (Chessground customSvg shapes, 100×100 viewBox per square).
// The losing king gets a red badge that says how the game ended (# for mate, a flag for resignation,
// a clock for time), the winner's king a crown, and both kings a grey ½ in a draw.
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";

export interface EndInfo { winner: "w" | "b" | null; termination: string }

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Glyphs drawn on a 24×24 grid centred on 0,0 (so they can be scaled around the centre). */
const GLYPH: Record<string, string> = {
  mate: `<path d="M-2.6 -7 L-4.2 7 M3.4 -7 L1.8 7 M-6.4 -2.6 L6.6 -2.6 M-7 2.8 L6 2.8" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
  flag: `<path d="M-5 8 L-5 -7.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M-4.2 -7.2 C-1 -9 1.6 -5 6.4 -6.6 L6.4 1.2 C1.6 2.8 -1 -1.2 -4.2 0.6 Z" fill="#fff"/>`,
  clock: `<circle cx="0" cy="0.6" r="7.2" fill="none" stroke="#fff" stroke-width="2.3"/><path d="M0 -3.4 L0 0.9 L3 2.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  crown: `<path d="M-7.6 5 L-8.4 -4.6 L-3.8 -0.6 L0 -7.4 L3.8 -0.6 L8.4 -4.6 L7.6 5 Z" fill="#fff" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/><rect x="-7.6" y="6" width="15.2" height="2.4" rx="1" fill="#fff"/>`,
  half: `<text x="0" y="4.6" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="13.5" fill="#fff">½</text>`,
};
const COLOR = { lose: "#d64a3a", win: "#58a33c", draw: "#8b96a5" };

function badge(glyph: string, color: string, delay: number) {
  const anim = reduceMotion()
    ? ""
    : `<animateTransform attributeName="transform" type="scale" values="0;1.22;0.94;1" keyTimes="0;0.55;0.8;1" dur="0.42s" begin="${delay}s" fill="freeze"/>`;
  // translate to the top-right corner, then scale around the badge centre
  return `<g transform="translate(78 22)"><g transform="scale(${anim ? 0 : 1})">${anim}` +
    `<circle r="19" fill="${color}" stroke="#fff" stroke-width="3"/><g transform="scale(1.05)">${glyph}</g></g></g>`;
}

function kingSquares(fen: string): { w?: Key; b?: Key } {
  const out: { w?: Key; b?: Key } = {};
  fen.split(" ")[0].split("/").forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += Number(ch); continue; }
      if (ch === "K" || ch === "k") out[ch === "K" ? "w" : "b"] = `${"abcdefgh"[f]}${8 - r}` as Key;
      f++;
    }
  });
  return out;
}

export function endShapes(fen: string, end: EndInfo | null | undefined): DrawShape[] {
  if (!end || end.termination === "aborted") return [];
  const k = kingSquares(fen);
  const shapes: DrawShape[] = [];
  const add = (sq: Key | undefined, html: string) => { if (sq) shapes.push({ orig: sq, customSvg: { html } }); };
  if (!end.winner) {
    add(k.w, badge(GLYPH.half, COLOR.draw, 0.1));
    add(k.b, badge(GLYPH.half, COLOR.draw, 0.22));
    return shapes;
  }
  const loser = end.winner === "w" ? "b" : "w";
  const how = end.termination === "checkmate" ? GLYPH.mate : end.termination === "timeout" ? GLYPH.clock : GLYPH.flag;
  add(k[loser], badge(how, COLOR.lose, 0.12));
  add(k[end.winner], badge(GLYPH.crown, COLOR.win, 0.34));
  return shapes;
}
