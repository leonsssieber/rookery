import { useEffect, useRef } from "react";
import { basePoints, DIFFICULTIES, LEVELS_PER_TIER, MAX_LEVEL, pawnSvg, TIER_COLORS, TIERS, type Difficulty, type PathResult, type PathView } from "../lib/path";

export const Flame = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c1 3.2-1.6 4.9-1.6 7.4 0 1.3.9 2.2 1.9 2.2 1.6 0 2.3-1.6 1.9-3.4 2.9 1.9 4.8 4.9 4.8 7.9 0 3.7-3.1 6.4-7 6.4s-7-2.7-7-6.4c0-4.7 4.2-7.5 7-14.1z" fill="currentColor" /></svg>
);

/** The pawn, as an <img>-like inline drawing. */
export const Pawn = ({ tier, size = 40, id }: { tier: number; size?: number; id: string }) => (
  <span className="path-pawn" dangerouslySetInnerHTML={{ __html: pawnSvg(tier, size, id) }} />
);

export function PathPanel(p: { view: PathView; result: PathResult | null; difficulty: Difficulty; setDifficulty: (d: Difficulty) => void; onMap?: () => void }) {
  const { view: v, result: r } = p;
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
        {p.onMap && <button className="btn btn-sm btn-ghost" onClick={p.onMap}>Map</button>}
      </div>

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

/** The 20 levels of the current tier as a trail of stepping stones, climbing from the bottom. */
export function PathTrail({ view: v, onStart }: { view: PathView; onStart: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const W = 320, STEP = 84, TOP = 150, BOTTOM = 70;
  const H = TOP + (LEVELS_PER_TIER - 1) * STEP + BOTTOM;
  const [light, dark, trim] = TIER_COLORS[v.tier];
  const stones = Array.from({ length: LEVELS_PER_TIER }, (_, i) => ({
    n: i + 1,
    x: W / 2 + Math.sin(i * 0.95) * 78,
    y: H - BOTTOM - i * STEP,
  }));
  // Simple trees and bushes on the side away from the trail, the same every time.
  const scenery = stones.filter((_, i) => i % 3 === 1).map((s, k) => ({ x: s.x > W / 2 ? s.x - 120 + (k % 2) * 14 : s.x + 116 - (k % 2) * 14, y: s.y + 8, big: k % 2 === 0 }));
  const trail = stones.map((s, i) => (i ? `S${(stones[i - 1].x + s.x) / 2 + (i % 2 ? 30 : -30)} ${(stones[i - 1].y + s.y) / 2} ${s.x} ${s.y}` : `M${s.x} ${s.y}`)).join(" ");
  const pct = Math.min(100, (v.levelPoints / v.levelNeed) * 100);
  const nextTier = TIERS[v.tier + 1];

  // Start with your own level in view.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const here = stones[v.tierLevel - 1];
    el.scrollTop = (here.y / H) * el.scrollHeight - el.clientHeight * 0.6;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.tier, v.tierLevel]);

  return (
    <div className="trail-wrap" style={{ ["--tier-light" as string]: light, ["--tier-dark" as string]: dark }}>
      <div className="trail-scroll" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${TIERS[v.tier]} path: level ${v.tierLevel} of ${LEVELS_PER_TIER}`}>
          <defs>
            <linearGradient id="trail-ground" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#25303a" /><stop offset="1" stopColor="#2d4a33" />
            </linearGradient>
          </defs>
          <rect width={W} height={H} fill="url(#trail-ground)" />
          {/* faint checkered field, a nod to the board */}
          {Array.from({ length: Math.ceil(H / 40) * 8 }, (_, k) => {
            const r = Math.floor(k / 8), c = k % 8;
            return (r + c) % 2 ? <rect key={k} x={c * 40} y={r * 40} width="40" height="40" fill="#ffffff" opacity="0.025" /> : null;
          })}
          {nextTier && (
            <g className="trail-gate">
              <rect x={W / 2 - 92} y="26" width="184" height="72" rx="14" fill="rgba(0,0,0,0.35)" stroke="rgba(255,255,255,0.12)" />
              <g transform={`translate(${W / 2 - 78} 36)`} dangerouslySetInnerHTML={{ __html: pawnSvg(v.tier + 1, 36, "gate") }} />
              <text x={W / 2 - 30} y="56" fill="#f0eee9" fontSize="15" fontWeight="800">{nextTier}</text>
              <text x={W / 2 - 30} y="76" fill="#b9bdc4" fontSize="11">after level {LEVELS_PER_TIER}</text>
            </g>
          )}
          <path d={trail} fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth="30" strokeLinecap="round" />
          <path d={trail} fill="none" stroke="#c9b58c" strokeOpacity="0.28" strokeWidth="22" strokeLinecap="round" strokeDasharray="2 10" />
          {scenery.map((t, k) => (
            <g key={k} transform={`translate(${t.x} ${t.y})`} aria-hidden="true">
              <ellipse cx="0" cy="20" rx={t.big ? 22 : 15} ry="6" fill="rgba(0,0,0,0.25)" />
              {t.big && <rect x="-3" y="2" width="6" height="18" rx="2" fill="#6b4a2b" />}
              <circle cx="0" cy={t.big ? -8 : 8} r={t.big ? 20 : 13} fill="#3f7a3a" />
              <circle cx={t.big ? -8 : -5} cy={t.big ? -14 : 4} r={t.big ? 10 : 6} fill="#5a9a4c" />
            </g>
          ))}
          {stones.map((s) => {
            const done = s.n < v.tierLevel, here = s.n === v.tierLevel;
            const top = done ? "#7cc35a" : here ? light : "#59606a";
            const side = done ? "#4d8a36" : here ? dark : "#3c4249";
            return (
              <g key={s.n} transform={`translate(${s.x} ${s.y}) scale(1.25)`}><g className={here ? "stone here" : "stone"}>
                <path d="M0 4 L38 -16 L0 -36 L-38 -16 Z" transform="translate(0 12)" fill={side} />
                <path d="M0 0 L38 -16 L0 -32 L-38 -16 Z" transform="translate(0 12)" fill={top} stroke={here ? trim : "rgba(255,255,255,0.15)"} strokeWidth={here ? 2 : 1} />
                {done ? <path d="M-9 -5 l6 6 12 -12" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
                  : !here && <text y="2" textAnchor="middle" fontSize="16" fontWeight="800" fill="#d5d8dd">{s.n}</text>}
                {here && <g transform="translate(-20 -60)" dangerouslySetInnerHTML={{ __html: pawnSvg(v.tier, 40, "here") }} />}
              </g></g>
            );
          })}
        </svg>
      </div>
      <div className="trail-foot">
        <div className="trail-level">
          <span dangerouslySetInnerHTML={{ __html: pawnSvg(v.tier, 22, "foot") }} />
          <strong>{TIERS[v.tier]} {v.tierLevel}</strong>
          <span className="muted small">{v.levelPoints} / {v.levelNeed}</span>
          <span className={`path-streak ${v.streak >= 2 ? "hot" : ""}`}><Flame /> {v.streak}</span>
        </div>
        <div className="path-bar"><span style={{ width: `${pct}%` }} /></div>
        <button className="btn btn-primary btn-lg trail-go" onClick={onStart}>Solve puzzles</button>
      </div>
    </div>
  );
}
