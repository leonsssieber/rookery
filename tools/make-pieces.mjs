// Builds Rookery's own 3D-lit piece set from the cburnett shapes (GPLv2+, Colin M.L. Burnett).
// The outlines stay cburnett's. Each piece gets a lighting filter: its silhouette is blurred into a
// height map and lit from the top left, so the piece looks rounded, with a soft highlight and a
// shaded right side. Output: client/public/pieces/<out>/*.svg (GPL-3.0-or-later as a derivative).
// Usage: node tools/make-pieces.mjs [outDir=rookery]
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "client", "public", "pieces");
const src = path.join(root, "cburnett");
const out = path.join(root, process.argv[2] || "rookery");
fs.mkdirSync(out, { recursive: true });

// Colours per side: body fill, a slightly darker lower body, outline, inner detail lines.
const SIDE = {
  w: { top: "#fffefb", bottom: "#ece7dd", line: "#47433f", detail: "#47433f", spec: 0.3, diffuse: 1.17 },
  b: { top: "#5e5a56", bottom: "#3d3a37", line: "#1b1a18", detail: "#b3aea6", spec: 0.32, diffuse: 1.17 },
};

function defs(c) {
  const s = SIDE[c];
  return `<defs>
<linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.top}"/><stop offset="1" stop-color="${s.bottom}"/></linearGradient>
<filter id="lit" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
  <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="h"/>
  <feDiffuseLighting in="h" surfaceScale="4" diffuseConstant="${s.diffuse}" lighting-color="#fff" result="d"><feDistantLight azimuth="235" elevation="60"/></feDiffuseLighting>
  <feComposite in="d" in2="SourceAlpha" operator="in" result="dIn"/>
  <feBlend in="SourceGraphic" in2="dIn" mode="multiply" result="shaded"/>
  <feSpecularLighting in="h" surfaceScale="4" specularConstant="${s.spec}" specularExponent="14" lighting-color="#fff" result="sp"><fePointLight x="8" y="-6" z="30"/></feSpecularLighting>
  <feComposite in="sp" in2="SourceAlpha" operator="in" result="spIn"/>
  <feComposite in="shaded" in2="spIn" operator="arithmetic" k1="0" k2="1" k3="1" k4="0"/>
</filter>
</defs>`;
}

for (const file of fs.readdirSync(src).filter((f) => f.endsWith(".svg"))) {
  const c = file[0]; // w or b
  const s = SIDE[c];
  let svg = fs.readFileSync(path.join(src, file), "utf8");
  // A slightly tighter viewBox makes the pieces fill more of the square; outlines a touch finer.
  svg = svg.replace('width="45" height="45"', 'viewBox="1.25 1 42.5 42.5"').replaceAll('stroke-width="1.5"', 'stroke-width="1.4"');
  if (c === "w") {
    svg = svg.replaceAll('fill="#fff"', 'fill="url(#f)"').replaceAll('stroke="#000"', `stroke="${s.line}"`).replaceAll('fill="#000"', `fill="${s.detail}"`);
  } else {
    svg = svg
      .replaceAll('fill="#000"', 'fill="url(#f)"')
      .replaceAll('stroke="#000"', `stroke="${s.line}"`)
      .replaceAll(/(stroke|fill)="#(?:ececec|fff)"/g, `$1="${s.detail}"`);
  }
  // Wrap everything in one group that carries the lighting filter.
  svg = svg.replace(/(<svg[^>]*>)/, `$1${defs(c)}<g filter="url(#lit)"${c === "b" ? ' fill="url(#f)"' : ""}>`).replace(/<\/svg>$/, "</g></svg>");
  fs.writeFileSync(path.join(out, file), svg);
}
console.log("wrote", fs.readdirSync(out).length, "pieces to", out);
