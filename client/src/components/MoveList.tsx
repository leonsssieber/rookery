import { useEffect, useRef } from "react";

export function MoveList({ san, current, onSelect }: { san: string[]; current: number; onSelect?: (ply: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector(".mv.active")?.scrollIntoView({ block: "nearest" });
  }, [current, san.length]);
  const rows = [];
  for (let i = 0; i < san.length; i += 2) {
    rows.push(
      <div className="mv-row" key={i}>
        <span className="mv-no">{i / 2 + 1}.</span>
        <button className={`mv ${current === i + 1 ? "active" : ""}`} onClick={() => onSelect?.(i + 1)}>{san[i]}</button>
        {san[i + 1] !== undefined ? <button className={`mv ${current === i + 2 ? "active" : ""}`} onClick={() => onSelect?.(i + 2)}>{san[i + 1]}</button> : <span />}
      </div>,
    );
  }
  return (
    <div className="movelist" ref={ref}>
      {rows.length ? rows : <p className="muted small">No moves yet.</p>}
    </div>
  );
}

export function NavButtons({ ply, max, setPly }: { ply: number; max: number; setPly: (n: number) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.key === "ArrowLeft") setPly(Math.max(0, ply - 1));
      if (e.key === "ArrowRight") setPly(Math.min(max, ply + 1));
      if (e.key === "Home") setPly(0);
      if (e.key === "End") setPly(max);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ply, max, setPly]);
  return (
    <div className="nav-btns">
      <button onClick={() => setPly(0)} aria-label="First move" disabled={ply === 0}>«</button>
      <button onClick={() => setPly(Math.max(0, ply - 1))} aria-label="Previous move" disabled={ply === 0}>‹</button>
      <button onClick={() => setPly(Math.min(max, ply + 1))} aria-label="Next move" disabled={ply >= max}>›</button>
      <button onClick={() => setPly(max)} aria-label="Last move" disabled={ply >= max}>»</button>
    </div>
  );
}
