// Draws the default "Rookery" piece set from scratch: simple geometric shapes, one heavy
// outline, a flat fill and one shade band on the right. Original work for this site, no other
// set was traced or used. Licence: GPL-3.0-or-later, like the rest of the project.
// Usage: node tools/draw-pieces.mjs [outDir] [glass]   (default client/public/pieces/rookery)
// With "glass" it draws the see-through variant used by the glass interface style.
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] || "client/public/pieces/rookery");
fs.mkdirSync(out, { recursive: true });

// Each colour: outline, flat body, shade (right side), light rim (upper left).
const GLASS = process.argv[3] === "glass";
const COL = GLASS ? {
  // Frosted glass: cool tints, drawn see-through with a gloss on top (see svg()).
  w: { line: "#3b4856", body: "#eef4f9", shade: "#b3c2d1", rim: "#ffffff", alpha: 0.86 },
  b: { line: "#0a0e13", body: "#2b3542", shade: "#18202a", rim: "#8494a6", alpha: 0.84 },
} : {
  w: { line: "#2e2c2a", body: "#fbfaf7", shade: "#d4cfc6", rim: "#ffffff" },
  b: { line: "#252321", body: "#5b5856", shade: "#42403e", rim: "#77736f" },
};
const LINE = 3.1; // visible outline width, in a 100-unit square
const SHADE = [-6, -2.5]; // the body is shifted by this to leave a shade band on the right
const RIM = [2.6, 2.2]; // and by this for the thin light rim on the upper left

const base = { shapes: [`<rect x="21" y="76" width="58" height="12" rx="5"/>`], rim: false };

// A piece is a list of parts drawn back to front. The shapes in one part share one outline.
const PIECES = {
  P: [
    { shapes: [
      `<circle cx="50" cy="32" r="12"/>`,
      `<rect x="36" y="44" width="28" height="7" rx="3.5"/>`,
      `<path d="M41.5 50 C41.5 61 34 68 31 77 H69 C66 68 58.5 61 58.5 50 Z"/>`,
    ] },
    base,
  ],
  R: [
    { shapes: [
      `<path d="M29 16 H39.5 V23 H45 V16 H55 V23 H60.5 V16 H71 V32 Q71 37 66 37 H34 Q29 37 29 32 Z"/>`,
      `<path d="M35.5 36 H64.5 L67 77 H33 Z"/>`,
    ], details: [`<path d="M36 37.5 H64" class="soft"/>`] },
    base,
  ],
  N: [
    { shapes: [
      `<path d="M71 77 C75 60 74.5 43 67 31 C62 23 56.5 19 51.5 17.5 L49.5 9 L43 16.5 C35.5 19 29.5 25 26 32 L19.5 43.5 C17.5 48 20 53 25.5 52.5 C30.5 52 34.5 50 39 48 C43.5 46.5 45.5 50 43 55 C38.5 62.5 33 70 32 77 Z"/>`,
    ], details: [
      `<circle cx="40.5" cy="30" r="3" class="dot"/>`,
      `<path d="M24 45.5 L27.5 44"/>`,
    ] },
    base,
  ],
  B: [
    { shapes: [
      `<circle cx="50" cy="17" r="6"/>`,
      `<path d="M50 23 C38.5 31 32 42 34 53 C35 59 40 63.5 45 63.5 H55 C60 63.5 65 59 66 53 C68 42 61.5 31 50 23 Z"/>`,
      `<path d="M43.5 66 C43.5 71 38 74.5 34 77 H66 C62 74.5 56.5 71 56.5 66 Z"/>`,
    ], details: [`<path d="M57 33 L47.5 46.5"/>`] },
    { shapes: [`<rect x="37.5" y="61.5" width="25" height="8" rx="4"/>`] },
    base,
  ],
  Q: [
    { shapes: [
      `<path d="M28 77 C27 62 24 47 21 35 L37 51 L39 28 L50 48 L61 28 L63 51 L79 35 C76 47 73 62 72 77 Z"/>`,
      `<circle cx="21" cy="34" r="5.5"/>`, `<circle cx="39" cy="26" r="5.5"/>`,
      `<circle cx="61" cy="26" r="5.5"/>`, `<circle cx="79" cy="34" r="5.5"/>`,
    ], details: [`<path d="M30.5 66 C43 62.5 57 62.5 69.5 66" class="soft"/>`] },
    base,
  ],
  K: [
    { shapes: [
      `<rect x="46.5" y="6" width="7" height="22" rx="2.5"/>`,
      `<rect x="40.5" y="11" width="19" height="7" rx="2.5"/>`,
    ] },
    { shapes: [
      `<path d="M31 70 C25 64 21.5 56 22 48 C22.5 39.5 29.5 34 37 35 C43 36 47 40.5 50 46 C53 40.5 57 36 63 35 C70.5 34 77.5 39.5 78 48 C78.5 56 75 64 69 70 Z"/>`,
      `<path d="M50 25 C57.5 29.5 58.5 39 50 47 C41.5 39 42.5 29.5 50 25 Z"/>`,
    ], details: [`<path d="M42.5 37 C44 41.5 46.5 44.5 50 47.5 C53.5 44.5 56 41.5 57.5 37"/>`, `<path d="M50 50 V65" class="soft"/>`] },
    { shapes: [`<rect x="29" y="65" width="42" height="11" rx="5.5"/>`] },
    base,
  ],
};

function svg(color, key) {
  const c = COL[color];
  let defs = GLASS ? `<linearGradient id="gloss" x1="0" y1="0" x2="0.55" y2="0.9"><stop offset="0" stop-color="#fff" stop-opacity="0.75"/><stop offset="0.42" stop-color="#fff" stop-opacity="0.12"/><stop offset="0.6" stop-color="#fff" stop-opacity="0"/></linearGradient>` : "";
  let body = "";
  let gloss = "";
  PIECES[key].forEach((part, i) => {
    const id = `${key}${i}`;
    const shapes = part.shapes.join("");
    defs += `<clipPath id="c${id}">${shapes}</clipPath>`;
    if (part.rim !== false) {
      defs += `<mask id="m${id}"><g fill="#fff">${shapes}</g><g fill="#000" transform="translate(${RIM})">${shapes}</g></mask>`;
    }
    // 1. outline: the shapes stroked twice as wide, so the fill on top leaves LINE showing
    body += `<g fill="${c.line}" stroke="${c.line}" stroke-width="${LINE * 2}" stroke-linejoin="round">${shapes}</g>`;
    // 2. shade, then the body shifted left over it, then the light rim
    body += `<g clip-path="url(#c${id})"><g fill="${c.shade}">${shapes}</g>`;
    body += `<g fill="${c.body}" transform="translate(${SHADE})">${shapes}</g>`;
    if (part.rim !== false) body += `<rect width="100" height="100" fill="${c.rim}" mask="url(#m${id})"/>`;
    body += `</g>`;
    // glass: a gloss across the top of each part, drawn opaque over the see-through body
    if (GLASS) gloss += `<rect x="0" y="0" width="100" height="100" fill="url(#gloss)" clip-path="url(#c${id})" opacity="${color === "w" ? 0.9 : 0.45}"/>`;
    if (part.details) {
      const d = part.details.map((s) =>
        s.replace('class="dot"', `fill="${c.line}" stroke="none"`).replace('class="soft"', `stroke="${c.shade}" stroke-width="2.6"`),
      ).join("");
      body += `<g fill="none" stroke="${c.line}" stroke-width="${LINE}" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs><g transform="translate(2.5 4.5) scale(0.95)">${GLASS ? `<g opacity="${c.alpha}">${body}</g>${gloss}` : body}</g></svg>\n`;
}

for (const color of ["w", "b"]) for (const key of Object.keys(PIECES)) {
  fs.writeFileSync(path.join(out, `${color}${key}.svg`), svg(color, key));
}
console.log("wrote 12 pieces to", out);
