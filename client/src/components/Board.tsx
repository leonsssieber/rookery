import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Config } from "chessground/config";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useRef, useState } from "react";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.cburnett.css";
import type { Side } from "../lib/chess";
import { endShapes, type EndInfo } from "../lib/endfx";

export interface BoardProps {
  fen: string;
  orientation: Side;
  turnColor: Side;
  /** Which side the user may move. undefined = view only */
  movableColor?: Side | "both";
  dests?: Map<Key, Key[]>;
  lastMove?: [string, string];
  check?: boolean;
  shapes?: DrawShape[];
  premove?: boolean;
  /** Called with a UCI move. Return false to reject. */
  onMove?: (uci: string) => void;
  /** Is from->to a promotion? (we then ask which piece) */
  isPromotion?: (from: string, to: string) => boolean;
  apiRef?: (api: Api) => void;
  /** Change this number to force the board back to `fen` (e.g. after a rejected move). */
  version?: number;
  /** When set, the kings get end-of-game badges (# / flag / clock on the loser, a crown on the winner). */
  end?: EndInfo | null;
}

export function Board(p: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const hover = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      animation: { enabled: true, duration: 200 },
      disableContextMenu: true,
      blockTouchScroll: true,
      highlight: { lastMove: true, check: true },
      coordinates: true,
      draggable: { showGhost: true, distance: 3 },
      drawable: {
        enabled: true,
        visible: true,
        // Soft, see-through arrows: orange for a plain right-drag, then shift = red, alt = blue, shift+alt = green.
        brushes: {
          green: { key: "g", color: "#f0a033", opacity: 0.82, lineWidth: 15 },
          red: { key: "r", color: "#e2463b", opacity: 0.8, lineWidth: 11 },
          blue: { key: "b", color: "#3f8fe0", opacity: 0.8, lineWidth: 11 },
          yellow: { key: "y", color: "#68b34f", opacity: 0.8, lineWidth: 11 },
          paleBlue: { key: "pb", color: "#3f8fe0", opacity: 0.45, lineWidth: 14 },
          paleGreen: { key: "pg", color: "#68b34f", opacity: 0.45, lineWidth: 14 },
          paleRed: { key: "pr", color: "#e2463b", opacity: 0.45, lineWidth: 14 },
          paleGrey: { key: "pgr", color: "#4a4a4a", opacity: 0.35, lineWidth: 14 },
          purple: { key: "purple", color: "#8a4fbf", opacity: 0.65, lineWidth: 11 },
          pink: { key: "pink", color: "#ee2080", opacity: 0.5, lineWidth: 11 },
          white: { key: "white", color: "white", opacity: 0.9, lineWidth: 11 },
        },
      },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (orig, dest) => {
            const cur = propsRef.current;
            if (cur.isPromotion?.(orig, dest)) setPromo({ from: orig, to: dest });
            else cur.onMove?.(orig + dest);
          },
        },
      },
      premovable: { enabled: true },
    });
    p.apiRef?.(api.current);
    // Chessground measures the board once; re-measure whenever the layout changes size.
    const ro = new ResizeObserver(() => api.current?.redrawAll());
    ro.observe(el.current);

    // While a piece is dragged, frame the square under the pointer (Chessground has no such hint).
    const board = el.current;
    const onMoveDrag = (e: PointerEvent) => {
      const frame = hover.current;
      if (!frame) return;
      const drag = api.current?.state.draggable.current;
      if (!drag?.started) { frame.style.display = "none"; return; }
      const r = board.getBoundingClientRect();
      const size = r.width / 8;
      const col = Math.floor((e.clientX - r.left) / size);
      const row = Math.floor((e.clientY - r.top) / size);
      if (col < 0 || col > 7 || row < 0 || row > 7) { frame.style.display = "none"; return; }
      frame.style.display = "block";
      frame.style.width = frame.style.height = `${size}px`;
      frame.style.transform = `translate(${col * size}px, ${row * size}px)`;
    };
    const hide = () => { if (hover.current) hover.current.style.display = "none"; };
    document.addEventListener("pointermove", onMoveDrag);
    document.addEventListener("pointerup", hide);
    document.addEventListener("pointercancel", hide);
    return () => {
      ro.disconnect(); api.current?.destroy();
      document.removeEventListener("pointermove", onMoveDrag);
      document.removeEventListener("pointerup", hide);
      document.removeEventListener("pointercancel", hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const cfg: Config = {
      fen: p.fen,
      orientation: p.orientation,
      turnColor: p.turnColor,
      check: p.check,
      lastMove: p.lastMove as Key[] | undefined,
      viewOnly: false,
      movable: { color: p.movableColor, dests: p.dests || new Map() },
      premovable: { enabled: !!p.premove },
    };
    api.current?.set(cfg);
    if (!p.lastMove) api.current?.set({ lastMove: undefined });
  }, [p.fen, p.orientation, p.turnColor, p.check, p.lastMove?.[0], p.lastMove?.[1], p.movableColor, p.dests, p.premove, p.version]);

  useEffect(() => {
    api.current?.setAutoShapes([...(p.shapes || []), ...endShapes(p.fen, p.end)]);
  }, [p.shapes, p.end?.winner, p.end?.termination, p.end ? p.fen : ""]);

  const choose = (piece: string) => {
    if (!promo) return;
    const { from, to } = promo;
    setPromo(null);
    p.onMove?.(from + to + piece);
  };

  return (
    <div className="board-wrap">
      <div ref={el} className="board" />
      <div ref={hover} className="drag-over" aria-hidden="true" />
      {promo && (
        <div className="promo cg-wrap" role="dialog" aria-label="Choose promotion piece">
          {(["q", "r", "b", "n"] as const).map((pc) => (
            <button key={pc} className={`promo-piece ${p.turnColor} ${pc}`} onClick={() => choose(pc)} aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[pc]}>
              <piece className={`${p.turnColor} ${{ q: "queen", r: "rook", b: "bishop", n: "knight" }[pc]}`} />
            </button>
          ))}
          <button className="btn promo-cancel" onClick={() => { setPromo(null); api.current?.set({ fen: p.fen }); }}>Cancel</button>
        </div>
      )}
    </div>
  );
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements { piece: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> }
  }
}
