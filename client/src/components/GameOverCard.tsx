import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";

export interface EndPlayer { name: string; side: "w" | "b"; rating?: number | string; diff?: number; bot?: boolean }
interface Action { label: string; onClick?: () => void; to?: string; disabled?: boolean }

/**
 * Card that rises over the board when a game ends: who won and how, both players with their
 * rating change, and the next steps (review first). Appears after the king badges have popped.
 */
export function GameOverCard(p: {
  title: string;
  subtitle: string;
  tone: "win" | "loss" | "draw" | "neutral";
  players: [EndPlayer, EndPlayer];
  winner: "w" | "b" | null;
  reviewTo?: string;
  actions: Action[];
  onClose: () => void;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShown(true), 650); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") p.onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.onClose]);
  if (!shown) return null;

  const btn = (a: Action, cls = "btn") =>
    a.to ? <Link key={a.label} className={cls} to={a.to}>{a.label}</Link>
      : <button key={a.label} className={cls} onClick={a.onClick} disabled={a.disabled}>{a.label}</button>;

  return (
    <div className="gameover-layer" onClick={p.onClose}>
      <div className={`gameover-card tone-${p.tone}`} role="dialog" aria-modal="false" aria-labelledby="gameover-title" onClick={(e) => e.stopPropagation()}>
        <button className="gameover-x" onClick={p.onClose} aria-label="Close"><Icon name="cross" size={18} /></button>
        <header>
          <h2 id="gameover-title">{p.title}</h2>
          <p>{p.subtitle}</p>
        </header>
        <div className="gameover-players">
          {p.players.map((pl, i) => (
            <div key={i} className={`gameover-player ${p.winner === pl.side ? "won" : ""}`}>
              <span className={`avatar side-${pl.side} ${pl.bot ? "bot" : ""}`}>{pl.bot ? <Icon name="bot" size={26} /> : pl.name[0]?.toUpperCase()}</span>
              <strong>{pl.name}</strong>
              {pl.rating !== undefined && <span className="muted small">{pl.rating}</span>}
              {pl.diff !== undefined && <span className={`small ${pl.diff >= 0 ? "pos" : "neg"}`}>{pl.diff >= 0 ? `+${pl.diff}` : pl.diff}</span>}
            </div>
          )).reduce((acc: any[], el, i) => (i ? [...acc, <span key="vs" className="gameover-vs">vs</span>, el] : [el]), [])}
        </div>
        {p.reviewTo && <Link className="btn btn-primary gameover-review" to={p.reviewTo}><Icon name="analysis" size={18} /> Game review</Link>}
        <div className="gameover-actions">{p.actions.map((a) => btn(a))}</div>
      </div>
    </div>
  );
}
