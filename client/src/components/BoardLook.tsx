import { useState } from "react";
import {
  BOARD_THEMES, PIECE_KEYS, PIECE_SETS, clearPack, hasCustomBoard, hasCustomPieces, pieceKeyFromName,
  savePack, setBoard, setPieces, setUi, UI_STYLES, useTheme, type CustomPack, type PieceKey,
} from "../lib/theme";

const MAX_PIECE = 1.5 * 1024 * 1024;
const MAX_BOARD = 4 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

/** Piece set, board colours and an uploaded pack. Stored on this device, so guests can use it too. */
export function BoardLook() {
  const { pieces, board, pack, ui } = useTheme();
  const [msg, setMsg] = useState("");
  const customPieces = hasCustomPieces();
  const customBoard = hasCustomBoard();
  const missing = PIECE_KEYS.filter((k) => !pack.pieces[k]);

  async function uploadPieces(files: FileList | null) {
    if (!files?.length) return;
    const next: CustomPack = { ...pack, pieces: { ...pack.pieces } };
    const skipped: string[] = [];
    for (const f of Array.from(files)) {
      const key = pieceKeyFromName(f.name);
      if (!key || !f.type.startsWith("image/") || f.size > MAX_PIECE) { skipped.push(f.name); continue; }
      next.pieces[key as PieceKey] = await readAsDataUrl(f);
    }
    await savePack(next);
    const left = PIECE_KEYS.filter((k) => !next.pieces[k]);
    if (!left.length) setPieces("custom");
    setMsg([
      skipped.length ? `Skipped ${skipped.join(", ")} (name not recognised, not an image, or over 1.5 MB).` : "",
      left.length ? `Still missing: ${left.join(", ")}.` : "All 12 pieces are in. Your pieces are now in use.",
    ].filter(Boolean).join(" "));
  }

  async function uploadBoard(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > MAX_BOARD) { setMsg("The board must be an image under 4 MB."); return; }
    await savePack({ ...pack, boardImage: await readAsDataUrl(file) });
    setBoard("custom");
    setMsg("Board image is in use. It is stretched to a square, so a square image works best.");
  }

  async function setColours(light: string, dark: string) {
    await savePack({ ...pack, boardImage: undefined, light, dark });
    setBoard("custom");
  }

  return (
    <section className="card stack">
      <h2>Look</h2>
      <div className="mode-tabs ui-pick" role="radiogroup" aria-label="Interface style">
        {UI_STYLES.map((u) => (
          <button key={u.id} role="radio" aria-checked={ui === u.id} className={ui === u.id ? "active" : ""} onClick={() => setUi(u.id)}>{u.name}</button>
        ))}
      </div>
      <h2>Board and pieces</h2>
      <div className="swatches" role="radiogroup" aria-label="Pieces">
        {PIECE_SETS.map((s) => (
          <button key={s.id} role="radio" aria-checked={pieces === s.id} className={`piece-pick ${pieces === s.id ? "selected" : ""}`} onClick={() => setPieces(s.id)} title={s.note}>
            <img src={`/pieces/${s.id}/wN.svg`} alt="" />
            {s.name}
          </button>
        ))}
        {customPieces && (
          <button role="radio" aria-checked={pieces === "custom"} className={`piece-pick ${pieces === "custom" ? "selected" : ""}`} onClick={() => setPieces("custom")}>
            <img src={pack.pieces.wN} alt="" />
            Yours
          </button>
        )}
      </div>
      <div className="swatches" role="radiogroup" aria-label="Board colours">
        {BOARD_THEMES.map((t) => (
          <button key={t.id} role="radio" aria-checked={board === t.id} aria-label={t.name} title={t.name} className={`swatch ${board === t.id ? "selected" : ""}`} onClick={() => setBoard(t.id)}>
            <i style={{ background: t.light }} /><i style={{ background: t.dark }} /><i style={{ background: t.dark }} /><i style={{ background: t.light }} />
          </button>
        ))}
        {customBoard && (
          <button role="radio" aria-checked={board === "custom"} aria-label="Your board" title="Your board" className={`swatch ${board === "custom" ? "selected" : ""}`} onClick={() => setBoard("custom")}
            style={pack.boardImage ? { background: `url("${pack.boardImage}") center / cover` } : undefined}>
            {!pack.boardImage && <><i style={{ background: pack.light }} /><i style={{ background: pack.dark }} /><i style={{ background: pack.dark }} /><i style={{ background: pack.light }} /></>}
          </button>
        )}
      </div>

      <details className="pack">
        <summary>Use your own pieces or board</summary>
        <p className="small muted">
          Images stay on this device and are not uploaded to our server. Only use images you made or are allowed to use.
        </p>
        <label>
          Pieces: pick all 12 images at once (SVG, PNG or WebP, up to 1.5 MB each)
          <input type="file" accept="image/svg+xml,image/png,image/webp" multiple onChange={(e) => { void uploadPieces(e.target.files); e.target.value = ""; }} />
        </label>
        <p className="small muted">
          Name the files <code>wK</code>, <code>wQ</code>, <code>wR</code>, <code>wB</code>, <code>wN</code>, <code>wP</code> and <code>bK</code> … <code>bP</code>,
          or like <code>white-king.png</code>, <code>black_knight.svg</code>.
          {missing.length > 0 && missing.length < 12 && <> Still missing: {missing.join(", ")}.</>}
        </p>
        <label>
          Board: one square image of the whole board, with a8 at the top left (PNG, JPG or WebP, up to 4 MB)
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void uploadBoard(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <div className="row gap wrap">
          <label className="colour">Light squares<input type="color" value={pack.light || "#ebecd0"} onChange={(e) => void setColours(e.target.value, pack.dark || "#779556")} /></label>
          <label className="colour">Dark squares<input type="color" value={pack.dark || "#779556"} onChange={(e) => void setColours(pack.light || "#ebecd0", e.target.value)} /></label>
        </div>
        {msg && <p className="small" role="status">{msg}</p>}
        {(customPieces || customBoard || PIECE_KEYS.some((k) => pack.pieces[k])) && (
          <p><button className="btn btn-sm" onClick={() => { void clearPack(); setMsg("Your pack was removed."); }}>Remove my pack</button></p>
        )}
      </details>
    </section>
  );
}
