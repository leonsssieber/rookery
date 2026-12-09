// Builds Rookery's own shaded piece set from the cburnett shapes (GPLv2+, Colin M.L. Burnett).
// The outlines stay cburnett's; fills become soft vertical gradients with a top shine, outlines
// get softer colours. Output: client/public/pieces/rookery/*.svg (GPL-3.0-or-later as a derivative).
// Usage: node tools/make-pieces.mjs   (run after client/public/pieces/cburnett exists)
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "client", "public", "pieces");
const src = path.join(root, "cburnett");
const out = path.join(root, "rookery");
fs.mkdirSync(out, { recursive: true });

const DEFS = {
  w: `<defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#f3f0ea"/><stop offset="1" stop-color="#d2ccc2"/>
  </linearGradient>
  <linearGradient id="s" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset=".3" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
</defs>`,
  b: `<defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6e6a66"/><stop offset=".5" stop-color="#433f3c"/><stop offset="1" stop-color="#1f1d1b"/>
  </linearGradient>
  <linearGradient id="s" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
</defs>`,
};

for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".svg"))) {
  const color = file[0]; // w or b
  let svg = fs.readFileSync(path.join(src, file), "utf8");
  svg = svg.replace('width="45" height="45"', 'viewBox="0 0 45 45"');
  if (color === "w") {
    svg = svg.replaceAll('fill="#fff"', 'fill="url(#f)"').replaceAll('stroke="#000"', 'stroke="#38342f"').replaceAll('fill="#000"', 'fill="#38342f"');
  } else {
    svg = svg
      .replaceAll('fill="#000"', 'fill="url(#f)"')
      .replaceAll('stroke="#000"', 'stroke="#1c1a18"')
      .replaceAll('stroke="#ececec"', 'stroke="#d8d3cc"')
      .replaceAll('stroke="#fff"', 'stroke="#d8d3cc"')
      .replaceAll('fill="#ececec"', 'fill="#d8d3cc"')
      .replaceAll('fill="#fff"', 'fill="#d8d3cc"');
    // Shapes without a fill attribute inherit black: give the outer group the gradient.
    svg = svg.replace(/<g(?![^>]*fill=)/, '<g fill="url(#f)"');
  }
  // Insert the gradients, then lay a soft diagonal shine over the whole piece, clipped to its shapes.
  svg = svg.replace(/(<svg[^>]*>)/, `$1${DEFS[color]}`);
  const body = svg.slice(svg.indexOf("</defs>") + 7, svg.lastIndexOf("</svg>"));
  const shine = `<clipPath id="c">${body.replace(/<g[^>]*>|<\/g>/g, "").replace(/ (fill|stroke)[-a-z]*="[^"]*"/g, "")}</clipPath>`;
  svg = svg.replace("</defs>", `${shine}</defs>`).replace("</svg>", `<rect x="0" y="0" width="45" height="45" fill="url(#s)" clip-path="url(#c)"/></svg>`);
  fs.writeFileSync(path.join(out, file), svg);
}
console.log("wrote", fs.readdirSync(out).length, "pieces to", out);
