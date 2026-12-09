// Rookery pieces: 3D-lit pieces from the Merida shapes (GPLv2+, Armando Hernandez Marroquin).
// Merida draws each piece as a silhouette path plus an inner path (the white body on white pieces,
// the light detail lines on black ones). We recolour both and light the piece with an SVG filter:
// the silhouette is blurred into a height map and lit from the top left, so it looks rounded.
// Output is GPL-3.0-or-later as a derivative. Usage: node tools/make-pieces.mjs [outDir]
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "client", "public", "pieces");
const src = path.join(root, "merida");
const out = path.join(root, process.argv[2] || "rookery3d");
fs.mkdirSync(out, { recursive: true });

// Style knobs. Defaults are the shipped look; pass a JSON object as the 2nd argument to try variants.
const BASE = {
  w: { outer: "#3a3632", top: "#ffffff", bottom: "#d3cdc2", detail: "#3a3632", spec: 0.12, diffuse: 1.12 },
  b: { outer: "#2a2826", top: "#5f5b57", bottom: "#3a3734", detail: "#b3aea6", spec: 0.14, diffuse: 1.12 },
  blur: 2.4, height: 3, thin: 0.5, elevation: 62,
};
const opt = process.argv[3] ? JSON.parse(process.argv[3]) : {};
const K = { ...BASE, ...opt, w: { ...BASE.w, ...(opt.w || {}) }, b: { ...BASE.b, ...(opt.b || {}) } };

const defs = (s) => `<linearGradient id="f" x1="0.2" y1="0" x2="0.8" y2="1"><stop offset="0" stop-color="${s.top}"/><stop offset="1" stop-color="${s.bottom}"/></linearGradient>
<filter id="lit" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="${K.blur}" result="h"/>
  <feDiffuseLighting in="h" surfaceScale="${K.height}" diffuseConstant="${s.diffuse}" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="${K.elevation}"/></feDiffuseLighting>
  <feComposite in="d" in2="SourceAlpha" operator="in" result="dIn"/>
  <feBlend in="SourceGraphic" in2="dIn" mode="multiply" result="shaded"/>
  <feSpecularLighting in="h" surfaceScale="${K.height}" specularConstant="${s.spec}" specularExponent="10" lighting-color="#fff" result="sp"><fePointLight x="10" y="-6" z="32"/></feSpecularLighting>
  <feComposite in="sp" in2="SourceAlpha" operator="in" result="spIn"/>
  <feComposite in="shaded" in2="spIn" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>
</filter>`;

for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".svg"))) {
  const c = file[0];
  const s = K[c];
  const svg = fs.readFileSync(path.join(src, file), "utf8");
  const tag = svg.match(/<path[^>]*fill="#1f1a17"[^>]*>/)[0];
  const d = tag.match(/ d="([^"]+)"/)[1];
  // Second path: the white body (white pieces) or the light detail lines (black pieces).
  const inner = svg.match(/<path[^>]*fill="url\(#a\)"[^>]*>/)?.[0].match(/ d="([^"]+)"/)[1];
  // White: body = inner path, stroked in body colour so Merida's heavy outline gets thinner.
  // Black: body = silhouette; the detail lines are stroked in body colour so they get finer.
  const body = c === "w"
    ? `<path d="${d}" fill="${s.outer}"/><path d="${inner}" fill="url(#f)" stroke="url(#f)" stroke-width="${K.thin}" stroke-linejoin="round"/>`
    : `<path d="${d}" fill="url(#f)" stroke="${s.outer}" stroke-width="0.9" stroke-linejoin="round"/>${inner ? `<path d="${inner}" fill="${s.detail}" stroke="url(#f)" stroke-width="${K.thin * 0.6}"/>` : ""}`;
  const res = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="1.25 1.5 47.5 47.5"><defs>${defs(s)}</defs>
<g filter="url(#lit)" fill-rule="evenodd">${body}</g></svg>`;
  fs.writeFileSync(path.join(out, file), res);
}
console.log("wrote", fs.readdirSync(out).length, "pieces to", out);
