import { BOARD_THEMES, PIECE_SETS, setBoard, setPieces, useTheme } from "../lib/theme";

/** Piece set and board colour picker. Stored on this device, so guests can use it too. */
export function BoardLook() {
  const { pieces, board } = useTheme();
  return (
    <section className="card stack">
      <h2>Board and pieces</h2>
      <div className="swatches" role="radiogroup" aria-label="Pieces">
        {PIECE_SETS.map((s) => (
          <button key={s.id} role="radio" aria-checked={pieces === s.id} className={`piece-pick ${pieces === s.id ? "selected" : ""}`} onClick={() => setPieces(s.id)} title={s.note}>
            <img src={`/pieces/${s.id}/wN.svg`} alt="" />
            {s.name}
          </button>
        ))}
      </div>
      <div className="swatches" role="radiogroup" aria-label="Board colours">
        {BOARD_THEMES.map((t) => (
          <button key={t.id} role="radio" aria-checked={board === t.id} aria-label={t.name} title={t.name} className={`swatch ${board === t.id ? "selected" : ""}`} onClick={() => setBoard(t.id)}>
            <i style={{ background: t.light }} /><i style={{ background: t.dark }} /><i style={{ background: t.dark }} /><i style={{ background: t.light }} />
          </button>
        ))}
      </div>
    </section>
  );
}
