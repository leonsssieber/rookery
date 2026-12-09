// Our own arrow and square-highlight layer on top of Chessground. Chessground keeps handling the
// right-click drawing; we only paint the result: solid arrows drawn as one shape (so overlapping
// parts don't get darker), knight moves as an L, and right-clicked squares filled in.
import type { Api } from "chessground/api";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";

const SHAFT = 0.2; // all sizes in squares
const HEAD_W = 0.5;
const HEAD_L = 0.38;
const START = 0.28; // how far from the centre of the start square the arrow begins

type Pt = [number, number];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
const unit = (a: Pt): Pt => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const f = (n: number) => n.toFixed(3);

function centre(key: string, white: boolean): Pt {
  const file = key.charCodeAt(0) - 97, rank = Number(key[1]) - 1;
  return white ? [file + 0.5, 7 - rank + 0.5] : [7 - file + 0.5, rank + 0.5];
}

/** Path for the arrow body: straight, or an L for a knight jump (the long leg first, like the piece moves). */
function arrowSvg(orig: string, dest: string, white: boolean, color: string, opacity: number, current: boolean) {
  const a = centre(orig, white), b = centre(dest, white);
  const d = sub(b, a);
  const knight = (Math.abs(d[0]) === 1 && Math.abs(d[1]) === 2) || (Math.abs(d[0]) === 2 && Math.abs(d[1]) === 1);
  const pts: Pt[] = [];
  if (knight) {
    const corner: Pt = Math.abs(d[1]) === 2 ? [a[0], b[1]] : [b[0], a[1]];
    pts.push(add(a, mul(unit(sub(corner, a)), START)), corner);
  } else {
    pts.push(add(a, mul(unit(d), START)));
  }
  const lastFrom = knight ? pts[1] : a;
  const dir = unit(sub(b, lastFrom));
  const tip = b;
  const base = sub(tip, mul(dir, HEAD_L));
  pts.push(base);
  const n: Pt = [-dir[1], dir[0]];
  const h1 = add(base, mul(n, HEAD_W / 2)), h2 = sub(base, mul(n, HEAD_W / 2));
  const line = pts.map((p, i) => `${i ? "L" : "M"}${f(p[0])} ${f(p[1])}`).join(" ");
  // A group with its own opacity is composited once, so shaft and head never overlap darker.
  return `<g opacity="${opacity * (current ? 0.85 : 1)}">` +
    `<path d="${line}" fill="none" stroke="${color}" stroke-width="${SHAFT}" stroke-linejoin="miter" stroke-miterlimit="4"/>` +
    `<polygon points="${f(h1[0])},${f(h1[1])} ${f(tip[0])},${f(tip[1])} ${f(h2[0])},${f(h2[1])}" fill="${color}"/></g>`;
}

// Right-clicked squares are painted by Chessground itself (under the pieces) through these classes.
const MARK: Record<string, string> = { green: "mark-orange", red: "mark-red", blue: "mark-blue", yellow: "mark-green" };

/** Paints the arrows and returns the squares to highlight (key -> class). */
export function paintArrows(svg: SVGSVGElement, cg: Api): Map<Key, string> {
  const s = cg.state;
  const white = s.orientation === "white";
  const brushes = s.drawable.brushes;
  const list: { shape: DrawShape; current?: boolean; user?: boolean }[] = [
    ...s.drawable.autoShapes.filter((x) => !x.customSvg && !x.piece).map((shape) => ({ shape })),
    ...s.drawable.shapes.map((shape) => ({ shape, user: true })),
  ];
  const cur = s.drawable.current;
  if (cur?.orig) list.push({ shape: { orig: cur.orig, dest: cur.dest, brush: cur.brush }, current: true, user: true });
  const squares = new Map<Key, string>();
  let arrows = "";
  for (const { shape, current, user } of list) {
    const b = brushes[shape.brush || "green"] || brushes.green;
    if (!shape.dest || shape.dest === shape.orig) {
      if (current) continue; // a click that hasn't been released yet
      // A plain right-click marks the square red, as on most chess sites; hints from the app stay orange.
      squares.set(shape.orig, user && shape.brush === "green" ? "mark-red" : MARK[shape.brush || "green"] || "mark-orange");
    } else {
      arrows += arrowSvg(shape.orig, shape.dest, white, b.color, b.opacity, !!current);
    }
  }
  svg.innerHTML = arrows;
  return squares;
}
