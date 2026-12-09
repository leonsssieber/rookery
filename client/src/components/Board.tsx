import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Config } from "chessground/config";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import { useEffect, useRef, useState } from "react";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.cburnett.css";
import type { Side } from "../lib/chess";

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
}

export function Board(p: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const propsRef = useRef(p);
  propsRef.current = p;
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      coordinates: true,
      draggable: { showGhost: true },
      drawable: { enabled: true, visible: true },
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
    return () => { ro.disconnect(); api.current?.destroy(); };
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
    api.current?.setAutoShapes(p.shapes || []);
  }, [p.shapes]);

  const choose = (piece: string) => {
    if (!promo) return;
    const { from, to } = promo;
    setPromo(null);
    p.onMove?.(from + to + piece);
  };

  return (
    <div className="board-wrap">
      <div ref={el} className="board" />
      {promo && (
        <div className="promo cg-wrap" role="dialog" aria-label="Choose promotion piece">
          {(["q", "r", "b", "n"] as const).map((pc) => (
            <button key={pc} className={`promo-piece ${p.turnColor} ${pc}`} onClick={() => choose(pc)} aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[pc]}>
              <piece className={`${p.turnColor} ${{ q: "queen", r: "rook", b: "bishop", n: "knight" }[pc]}`} />
            </button>
          ))}
          <button className="promo-cancel" onClick={() => { setPromo(null); api.current?.set({ fen: p.fen }); }}>Cancel</button>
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
