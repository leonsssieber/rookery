// Builds the app's puzzle files from the Lichess puzzle database (CC0 / public domain).
//
//   1. Download https://database.lichess.org/lichess_db_puzzle.csv.zst into data/raw/
//   2. node tools/build-puzzles.mjs [perBucket=6000]
//
// Output: client/public/puzzles/r{rating}.json  (one file per 100 rating points)
//         client/public/puzzles/index.json       (bucket list + counts + themes)
//
// CSV format note: FEN is the position BEFORE the opponent's move. The first move in
// "Moves" is that opponent move (played automatically); the rest is the solution.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import zlib from "node:zlib";
import { Readable } from "node:stream";

const root = path.resolve(import.meta.dirname, "..");
const src = path.join(root, "data/raw/lichess_db_puzzle.csv.zst");
const outDir = path.join(root, "client/public/puzzles");
const PER_BUCKET = Number(process.argv[2] || 6000);
const MIN_R = 400, MAX_R = 3000;

// The Lichess file is a chain of independent zstd frames, each preceded by a
// "skippable frame" holding the next frame's compressed size. Node's streaming
// decoder stops at the first skippable frame, so decode frame by frame.
async function* zstFrames(file) {
  const fd = fs.openSync(file, "r");
  const size = fs.fstatSync(fd).size;
  const head = Buffer.alloc(12);
  let offset = 0;
  try {
    while (offset < size) {
      fs.readSync(fd, head, 0, 12, offset);
      const magic = head.readUInt32LE(0);
      if ((magic & 0xfffffff0) === 0x184d2a50) {
        const len = head.readUInt32LE(4);
        const frameSize = len >= 4 ? head.readUInt32LE(8) : 0;
        offset += 8 + len;
        if (!frameSize) continue;
        const buf = Buffer.alloc(frameSize);
        fs.readSync(fd, buf, 0, frameSize, offset);
        offset += frameSize;
        yield zlib.zstdDecompressSync(buf);
      } else {
        // Plain zstd without size headers: decode the rest in one go.
        const buf = Buffer.alloc(size - offset);
        fs.readSync(fd, buf, 0, buf.length, offset);
        yield zlib.zstdDecompressSync(buf);
        break;
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}
function openZst(file) {
  return Readable.from(zstFrames(file));
}

const buckets = new Map(); // bucket rating -> puzzles
const themeCounts = {};
let seen = 0, kept = 0;

const stream = openZst(src);
stream.on("error", (e) => {
  console.error(e);
  // The seek table at the very end is also a skippable frame; ignore errors after data.
  if (seen < 1000) throw e;
});
const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

for await (const line of rl) {
  if (!seen++) continue; // header
  const [id, fen, moves, rating, rd, popularity, plays, themes] = line.split(",");
  const r = Number(rating);
  if (Number(rd) > 90 || Number(popularity) < 80 || Number(plays) < 250) continue;
  if (r < MIN_R || r >= MAX_R + 100) continue;
  const b = Math.max(MIN_R, Math.min(MAX_R, Math.floor(r / 100) * 100));
  let list = buckets.get(b);
  if (!list) buckets.set(b, (list = []));
  if (list.length >= PER_BUCKET) continue;
  const t = themes.split(" ").filter(Boolean);
  list.push([id, fen, moves, r, t.join(" ")]);
  for (const th of t) themeCounts[th] = (themeCounts[th] || 0) + 1;
  kept++;
  if (kept % 20000 === 0) console.log(`kept ${kept} (scanned ${seen})`);
  if ([...buckets.values()].length === (MAX_R - MIN_R) / 100 + 1 && [...buckets.values()].every((l) => l.length >= PER_BUCKET)) break;
}
stream.destroy();

fs.mkdirSync(outDir, { recursive: true });
const index = { source: "Lichess puzzle database (CC0)", generated: new Date().toISOString(), buckets: [], themes: themeCounts, total: kept };
for (const [b, list] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
  fs.writeFileSync(path.join(outDir, `r${b}.json`), JSON.stringify(list));
  index.buckets.push({ rating: b, count: list.length });
}
fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index));
console.log(`Done: ${kept} puzzles in ${index.buckets.length} buckets (scanned ${seen} rows).`);
