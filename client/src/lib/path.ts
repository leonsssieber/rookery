// Puzzle path rules. Accounts: the server (server/src/path.ts) computes everything and this file
// only draws it. Guests: the same rules run here and progress is kept on this device.

export const TIERS = ["Pine", "Oak", "Granite", "Bronze", "Silver", "Gold", "Obsidian", "Royal"];
/** Pawn colours per tier: [light, dark, trim]. */
export const TIER_COLORS: [string, string, string][] = [
  ["#e6c48f", "#b38b55", "#8a6a3d"], // Pine
  ["#b07a45", "#704622", "#4f3016"], // Oak
  ["#b9bec4", "#6f757d", "#4d5157"], // Granite
  ["#e7a462", "#a35f26", "#73401a"], // Bronze
  ["#f3f5f8", "#a7aeb8", "#7d848e"], // Silver
  ["#ffe08a", "#d1a12c", "#9a7314"], // Gold
  ["#5b5468", "#1f1b26", "#a58bd6"], // Obsidian
  ["#8fb8ff", "#3a49b8", "#f2c94c"], // Royal
];
export const LEVELS_PER_TIER = 20;
export const MAX_LEVEL = TIERS.length * LEVELS_PER_TIER;
export type Difficulty = "easy" | "medium" | "hard";
export const DIFFICULTIES: { key: Difficulty; label: string }[] = [{ key: "easy", label: "Easy" }, { key: "medium", label: "Medium" }, { key: "hard", label: "Hard" }];
export const OFFSET: Record<Difficulty, number> = { easy: -250, medium: 0, hard: 250 };

export const need = (L: number) => 100 + 6 * (L - 1);
export const cum = (L: number) => (L - 1) * 100 + 3 * (L - 1) * (L - 2);
export const target = (L: number) => 400 + (Math.min(L, MAX_LEVEL) - 1) * 14;
export function levelOf(points: number) {
  let L = 1;
  while (L < MAX_LEVEL && points >= cum(L + 1)) L++;
  return L;
}
const tierOf = (L: number) => Math.floor((L - 1) / LEVELS_PER_TIER);
const BASE: Record<Difficulty, (t: number) => number> = { easy: (t) => 12 + t, medium: (t) => 16 + 2 * t, hard: (t) => 22 + 3 * t };
export function classify(rating: number, L: number): Difficulty | null {
  const d = rating - target(L);
  if (d < -420 || d > 470) return null;
  return d < -125 ? "easy" : d <= 125 ? "medium" : "hard";
}
/** Points a solve is worth before bonuses (shown on the difficulty buttons). */
export const basePoints = (d: Difficulty, level: number) => BASE[d](tierOf(level));

export interface PathView {
  points: number; level: number; tier: number; tierLevel: number; levelPoints: number; levelNeed: number; target: number;
  streak: number; bestStreak: number; dayCount: number; hardest: number; prestige: number;
}
export interface PathResult extends PathView {
  gained: number; difficulty: Difficulty; bonuses: { label: string; points: number }[]; levelUp: boolean; tierUp: boolean; prestiged: boolean;
}

// ---- guest copy ----
interface Local { points: number; streak: number; best_streak: number; day: string; day_count: number; hardest: number; prestige: number }
const KEY = "rookery.puzzlePoints";
const today = () => new Date().toISOString().slice(0, 10);

function loadLocal(): Local {
  try { const v = JSON.parse(localStorage.getItem(KEY) || ""); if (typeof v?.points === "number") return v; } catch { /* */ }
  // Carry over the old 30-level guest path at the same puzzle difficulty.
  let L = 1;
  try { const o = JSON.parse(localStorage.getItem("rookery.puzzlePath") || ""); if (o?.level) L = 1 + Math.floor(((Math.min(o.level, 30) - 1) * 85) / 14); } catch { /* */ }
  return { points: cum(Math.min(L, MAX_LEVEL)), streak: 0, best_streak: 0, day: "", day_count: 0, hardest: 0, prestige: 0 };
}

export function viewOf(r: Local): PathView {
  const level = levelOf(r.points);
  return { points: r.points, level, tier: tierOf(level), tierLevel: ((level - 1) % LEVELS_PER_TIER) + 1, levelPoints: r.points - cum(level), levelNeed: need(level),
    target: target(level), streak: r.streak, bestStreak: r.best_streak, dayCount: r.day === today() ? r.day_count : 0, hardest: r.hardest, prestige: r.prestige };
}
export const localPathView = () => viewOf(loadLocal());

export function reportLocal(puzzleRating: number, solved: boolean): PathResult | null {
  const r = loadLocal();
  const before = levelOf(r.points);
  const diff = classify(puzzleRating, before);
  if (!diff) return null;
  const bonuses: { label: string; points: number }[] = [];
  let gained = 0;
  if (r.day !== today()) { r.day = today(); r.day_count = 0; }
  if (solved) {
    const t = tierOf(before);
    gained = BASE[diff](t);
    r.streak += 1; r.best_streak = Math.max(r.best_streak, r.streak);
    if (r.streak >= 2) bonuses.push({ label: `Streak of ${r.streak}`, points: Math.min(r.streak, 12) * 2 });
    r.day_count += 1;
    if (r.day_count === 3) bonuses.push({ label: "Daily bonus: 3 solved today", points: 25 + 5 * t });
    if (r.hardest > 0 && puzzleRating > r.hardest) bonuses.push({ label: `Hardest puzzle yet (${puzzleRating})`, points: 20 });
    if (puzzleRating > r.hardest) r.hardest = puzzleRating;
    gained += bonuses.reduce((s, b) => s + b.points, 0);
  } else r.streak = 0;
  r.points += gained;
  let prestiged = false;
  const end = cum(MAX_LEVEL + 1);
  if (r.points >= end) { r.points -= end; r.prestige += 1; prestiged = true; }
  localStorage.setItem(KEY, JSON.stringify(r));
  const after = levelOf(r.points);
  return { ...viewOf(r), gained, difficulty: diff, bonuses, levelUp: prestiged || after > before, tierUp: prestiged || tierOf(after) > tierOf(before), prestiged };
}

/** Our own pawn drawing, coloured for a tier (viewBox 0 0 40 48). */
export function pawnSvg(tier: number, size = 40, id = "p") {
  const [light, dark, trim] = TIER_COLORS[Math.max(0, Math.min(TIERS.length - 1, tier))];
  const g = `pg-${id}-${tier}`;
  return `<svg width="${size}" height="${(size * 48) / 40}" viewBox="0 0 40 48" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>` +
    `<g stroke="${trim}" stroke-width="1.6" stroke-linejoin="round" fill="url(#${g})">` +
    `<circle cx="20" cy="10" r="7"/>` +
    `<path d="M13.5 18.5 h13 l-1.5 3 c0 4 1.5 8 4.5 13 h-19 c3-5 4.5-9 4.5-13 z"/>` +
    `<path d="M8 35 h24 c2 0 3 1.5 3 3.2 v3.3 h-30 v-3.3 c0-1.7 1-3.2 3-3.2 z"/>` +
    `</g><ellipse cx="16.8" cy="7.6" rx="2.2" ry="1.5" fill="#fff" opacity="0.45"/></svg>`;
}
