// Copies the Stockfish (GPL-3) WASM engine into public/engine so it is served as static files.
import fs from "node:fs";
import path from "node:path";
const from = path.resolve("node_modules/stockfish/bin");
const to = path.resolve("public/engine");
fs.mkdirSync(to, { recursive: true });
for (const f of ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"]) fs.copyFileSync(path.join(from, f), path.join(to, f));
fs.copyFileSync(path.resolve("node_modules/stockfish/Copying.txt"), path.join(to, "COPYING.txt"));
console.log("Stockfish copied to public/engine");
