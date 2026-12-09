// Rookery pieces: 3D-lit pieces from the Merida shapes (GPLv2+, Armando Hernandez Marroquin).
// Merida draws each piece as a silhouette path plus an inner path (the white body on white pieces,
// the light detail lines on black ones). We recolour both and light the piece with an SVG filter:
// the silhouette is blurred into a height map and lit from the top left, so it looks rounded.
// Output is GPL-3.0-or-later as a derivative. Usage: node tools/make-pieces.mjs [outDir]
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "client", "public", "pieces");
const src = path.join(root, "merida");
const out = path.join(root, process.argv[2] || "rookery");
fs.mkdirSync(out, { recursive: true });

const SIDE = {
  // outer: Merida's silhouette path; inner: its second path (body on white, details on black)
  w: { outer: "#45413d", inner: "url(#f)", top: "#fffefb", bottom: "#e6e1d6", spec: 0.3, diffuse: 1.17 },
  b: { outer: "url(#f)", inner: "#c4beb5", top: "#5f5b57", bottom: "#383532", spec: 0.32, diffuse: 1.17 },
};

const filter = (s) => `<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.top}"/><stop offset="1" stop-color="${s.bottom}"/></linearGradient>
<filter id="lit" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="1.8" result="h"/>
  <feDiffuseLighting in="h" surfaceScale="4" diffuseConstant="${s.diffuse}" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="60"/></feDiffuseLighting>
  <feComposite in="d" in2="SourceAlpha" operator="in" result="dIn"/>
  <feBlend in="SourceGraphic" in2="dIn" mode="multiply" result="shaded"/>
  <feSpecularLighting in="h" surfaceScale="4" specularConstant="${s.spec}" specularExponent="14" lighting-color="#fff" result="sp"><fePointLight x="10" y="-6" z="32"/></feSpecularLighting>
  <feComposite in="sp" in2="SourceAlpha" operator="in" result="spIn"/>
  <feComposite in="shaded" in2="spIn" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>
</filter>`;

for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".svg"))) {
  const c = file[0];
  const s = SIDE[c];
  const svg = fs.readFileSync(path.join(src, file), "utf8");
  const tag = svg.match(/<path[^>]*fill="#1f1a17"[^>]*>/)[0];
  const d = tag.match(/ d="([^"]+)"/)[1];
  // Second layer: the white body (white pieces) or the light detail lines (black pieces).
  const inner = svg.match(/<path[^>]*fill="url\(#a\)"[^>]*>/)?.[0].match(/ d="([^"]+)"/)[1];
  const res = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 1 48 48"><defs>${filter(s)}</defs>
<g filter="url(#lit)" fill-rule="evenodd">
<path d="${d}" fill="${s.outer}"/>
${inner ? `<path d="${inner}" fill="${s.inner}"/>` : ""}
</g></svg>`;
  fs.writeFileSync(path.join(out, file), res);
}
console.log("wrote", fs.readdirSync(out).length, "pieces to", out);
