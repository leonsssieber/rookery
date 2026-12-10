import { useEffect, useRef } from "react";
import { basePoints, DIFFICULTIES, LEVELS_PER_TIER, MAX_LEVEL, pawnSvg, TIERS, type Difficulty, type PathResult, type PathView } from "../lib/path";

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

/** The 20 levels of the current tier as a winding column of level tiles, climbing from the bottom. */
export function PathTrail({ view: v, onStart }: { view: PathView; onStart: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const W = 300, ROW = 78, TOP = 120, BOTTOM = 56;
  const H = TOP + (LEVELS_PER_TIER - 1) * ROW + BOTTOM;
  const nodes = Array.from({ length: LEVELS_PER_TIER }, (_, i) => ({ n: i + 1, x: W / 2 + Math.sin(i * 0.9) * 70, y: H - BOTTOM - i * ROW }));
  const line = (list: typeof nodes) => list.map((p, i) => (i ? `S${(list[i - 1].x + p.x) / 2 + (i % 2 ? 26 : -26)} ${(list[i - 1].y + p.y) / 2} ${p.x} ${p.y}` : `M${p.x} ${p.y}`)).join(" ");
  const pct = Math.min(100, (v.levelPoints / v.levelNeed) * 100);
  const nextTier = TIERS[v.tier + 1];
  const here = nodes[v.tierLevel - 1];

  // Open with your own level in view.
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = here.y - el.clientHeight * 0.55;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.tier, v.tierLevel]);

  return (
    <div className="trail-wrap card">
      <div className="trail-head">
        <Pawn tier={v.tier} size={34} id="head" />
        <div className="trail-head-text">
          <strong>{TIERS[v.tier]}</strong>
          <span>Level {v.tierLevel} of {LEVELS_PER_TIER}</span>
        </div>
        {nextTier && <span className="trail-next" title={`${nextTier} comes after level ${LEVELS_PER_TIER}`}><Pawn tier={v.tier + 1} size={18} id="next" />{nextTier}</span>}
      </div>
      <div className="trail-scroll" ref={box}>
        <div className="trail-col" style={{ width: W, height: H }}>
          <svg className="trail-lines" width={W} height={H} aria-hidden="true">
            <path d={line(nodes)} className="trail-line" />
            <path d={line(nodes.slice(0, v.tierLevel))} className="trail-line done" />
          </svg>
          {nextTier && (
            <div className="trail-gate" style={{ left: W / 2, top: 44 }}>
              <Pawn tier={v.tier + 1} size={26} id="gate" />
              <span><strong>{nextTier}</strong><small>after level {LEVELS_PER_TIER}</small></span>
            </div>
          )}
          {nodes.map((p) => {
            const state = p.n < v.tierLevel ? "done" : p.n === v.tierLevel ? "here" : "ahead";
            return (
              <div key={p.n} className={`trail-node ${state}${p.n % 5 === 0 ? " milestone" : ""}`} style={{ left: p.x, top: p.y }}
                aria-label={`Level ${p.n}${state === "done" ? ", done" : state === "here" ? ", you are here" : ""}`}>
                {state === "done" ? <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  : state === "here" ? <Pawn tier={v.tier} size={34} id="here" /> : p.n}
                {state === "here" && <span className={`trail-you ${p.x > W / 2 ? "left" : "right"}`}>Level {p.n}<small>puzzles ~{v.target}</small></span>}
              </div>
            );
          })}
        </div>
      </div>
      <div className="trail-foot">
        <div className="trail-level">
          <span><strong>{v.levelPoints}</strong> / {v.levelNeed} points to the next level</span>
          <span className={`path-streak ${v.streak >= 2 ? "hot" : ""}`} title={`Best streak: ${v.bestStreak}`}><Flame /> {v.streak}</span>
        </div>
        <div className="path-bar"><span style={{ width: `${pct}%` }} /></div>
        <button className="btn btn-primary btn-lg trail-go" onClick={onStart}>Solve puzzles</button>
      </div>
    </div>
  );
}
