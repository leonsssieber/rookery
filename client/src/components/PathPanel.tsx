import { useState } from "react";
import { basePoints, DIFFICULTIES, LEVELS_PER_TIER, MAX_LEVEL, pawnSvg, TIERS, type Difficulty, type PathResult, type PathView } from "../lib/path";

const Flame = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c1 3.2-1.6 4.9-1.6 7.4 0 1.3.9 2.2 1.9 2.2 1.6 0 2.3-1.6 1.9-3.4 2.9 1.9 4.8 4.9 4.8 7.9 0 3.7-3.1 6.4-7 6.4s-7-2.7-7-6.4c0-4.7 4.2-7.5 7-14.1z" fill="currentColor" /></svg>
);

/** The pawn, as an <img>-like inline drawing. */
export const Pawn = ({ tier, size = 40, id }: { tier: number; size?: number; id: string }) => (
  <span className="path-pawn" dangerouslySetInnerHTML={{ __html: pawnSvg(tier, size, id) }} />
);

export function PathPanel(p: { view: PathView; result: PathResult | null; difficulty: Difficulty; setDifficulty: (d: Difficulty) => void }) {
  const { view: v, result: r } = p;
  const [map, setMap] = useState(false);
  const pct = Math.min(100, (v.levelPoints / v.levelNeed) * 100);
  const lastLevel = v.level >= MAX_LEVEL;
  return (
    <div className="path-panel">
      <div className="path-top">
        <Pawn tier={v.tier} size={44} id="top" />
        <div className="path-title">
          <strong>{TIERS[v.tier]} {v.tierLevel}</strong>
          <span className="muted small">Level {v.level} of {MAX_LEVEL}{v.prestige > 0 ? ` · prestige ${v.prestige}` : ""} · puzzles about {v.target}</span>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={() => setMap((m) => !m)} aria-expanded={map}>{map ? "Hide map" : "Map"}</button>
      </div>

      {map && <PathMap view={v} />}

      <div className="path-bar" role="progressbar" aria-valuemin={0} aria-valuemax={v.levelNeed} aria-valuenow={v.levelPoints} aria-label="Points to the next level">
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="path-bar-legend small">
        <span><strong>{v.levelPoints}</strong> / {v.levelNeed} points</span>
        <span className={`path-streak ${v.streak >= 2 ? "hot" : ""}`} title={`Best streak: ${v.bestStreak}`}><Flame /> {v.streak}</span>
        <span className="muted">{lastLevel ? "Last level" : `Level ${v.level + 1}`}</span>
      </div>

      <div className="path-diff" role="radiogroup" aria-label="Difficulty">
        {DIFFICULTIES.map((d) => (
          <button key={d.key} role="radio" aria-checked={p.difficulty === d.key} className={p.difficulty === d.key ? "on" : ""} onClick={() => p.setDifficulty(d.key)}>
            {d.label}<small>{basePoints(d.key, v.level)} pts</small>
          </button>
        ))}
      </div>

      {r ? (
        <div className={`path-gain ${r.gained ? "" : "miss"}`} key={r.points + ":" + r.streak}>
          {r.levelUp ? (
            <div className="path-levelup">
              {r.tierUp && <Pawn tier={r.tier} size={56} id="up" />}
              <strong>{r.prestiged ? "Path complete: a new prestige pawn!" : r.tierUp ? `Welcome to ${TIERS[r.tier]}!` : `Level up: ${TIERS[r.tier]} ${r.tierLevel}`}</strong>
            </div>
          ) : null}
          {r.gained ? (
            <>
              <span className="path-plus">+{r.gained}</span>
              <ul>
                <li>Solved ({r.difficulty}) <span>+{r.gained - r.bonuses.reduce((s, b) => s + b.points, 0)}</span></li>
                {r.bonuses.map((b) => <li key={b.label}>{b.label} <span>+{b.points}</span></li>)}
              </ul>
            </>
          ) : <span className="small muted">Missed. No points lost, but your streak starts again.</span>}
        </div>
      ) : (
        <p className="small muted path-hint">
          {v.dayCount < 3 ? `Solve ${3 - v.dayCount} more today for the daily bonus. ` : "Daily bonus collected. "}
          Streaks add extra points. A miss costs nothing but the streak.
        </p>
      )}
    </div>
  );
}

/** The 20 levels of the current tier as a winding path, and the tiers ahead. */
function PathMap({ view: v }: { view: PathView }) {
  const cols = 5, w = 280, rowH = 46;
  const pts = Array.from({ length: LEVELS_PER_TIER }, (_, i) => {
    const row = Math.floor(i / cols), c = i % cols;
    const col = row % 2 === 0 ? c : cols - 1 - c; // snake
    return { x: 28 + col * ((w - 56) / (cols - 1)), y: 22 + row * rowH, n: i + 1 };
  });
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  return (
    <div className="path-map">
      <svg viewBox={`0 0 ${w} ${22 * 2 + rowH * 3}`} width="100%" aria-label={`${TIERS[v.tier]}: level ${v.tierLevel} of ${LEVELS_PER_TIER}`}>
        <path d={d} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <path d={pts.slice(0, v.tierLevel).map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ")} fill="none" stroke="#6fb84a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p) => {
          const done = p.n < v.tierLevel, here = p.n === v.tierLevel;
          return (
            <g key={p.n}>
              <circle cx={p.x} cy={p.y} r={here ? 15 : 11} fill={done ? "#6fb84a" : here ? "#2e3238" : "#3a3f46"} stroke={here ? "#6fb84a" : "rgba(255,255,255,0.12)"} strokeWidth={here ? 3 : 1.5} />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={here ? 12 : 10} fontWeight={700} fill={done ? "#fff" : here ? "#fff" : "#9aa0a8"}>{p.n}</text>
            </g>
          );
        })}
      </svg>
      <div className="path-tiers">
        {TIERS.map((t, i) => (
          <div key={t} className={`path-tier ${i < v.tier ? "done" : i === v.tier ? "here" : "locked"}`} title={t}>
            <Pawn tier={i} size={24} id={`map${i}`} />
            <small>{t}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
