// Puzzle path: 8 tiers of 20 levels, climbed with points. The client has a copy of the same
// rules (client/src/lib/path.ts) for guests; for accounts every point is computed here.
import { all, get, run } from "./db.js";
import { puzzleRating } from "./puzzles.js";

export const TIERS = ["Pine", "Oak", "Granite", "Bronze", "Silver", "Gold", "Obsidian", "Royal"];
export const LEVELS_PER_TIER = 20;
export const MAX_LEVEL = TIERS.length * LEVELS_PER_TIER; // 160
export type Difficulty = "easy" | "medium" | "hard";
const OFFSET: Record<Difficulty, number> = { easy: -250, medium: 0, hard: 250 };

/** Points needed to go from level L to L+1. */
export const need = (L: number) => 100 + 6 * (L - 1);
/** Total points at the start of level L. */
export const cum = (L: number) => (L - 1) * 100 + 3 * (L - 1) * (L - 2);
export const target = (L: number) => 400 + (Math.min(L, MAX_LEVEL) - 1) * 14;
export function levelOf(points: number) {
  let L = 1;
  while (L < MAX_LEVEL && points >= cum(L + 1)) L++;
  return L;
}
const tierOf = (L: number) => Math.floor((L - 1) / LEVELS_PER_TIER);
const BASE: Record<Difficulty, (t: number) => number> = { easy: (t) => 12 + t, medium: (t) => 16 + 2 * t, hard: (t) => 22 + 3 * t };
/** Which difficulty a puzzle counts as at this level, or null if it's not part of the level. */
export function classify(rating: number, L: number): Difficulty | null {
  const d = rating - target(L);
  if (d < -420 || d > 470) return null;
  return d < -125 ? "easy" : d <= 125 ? "medium" : "hard";
}

interface Row { user_id: number; points: number; streak: number; best_streak: number; day: string; day_count: number; hardest: number; prestige: number }
const today = () => new Date().toISOString().slice(0, 10); // UTC day

async function load(id: number): Promise<Row> {
  const r = await get<Row>("SELECT * FROM puzzle_points WHERE user_id=?", [id]);
  if (r) return r;
  // First visit since the points path: carry over the old 30-level path (same puzzle difficulty).
  const old = await get<{ level: number }>("SELECT level FROM puzzle_path WHERE user_id=?", [id]);
  const oldRating = old ? 400 + (Math.min(old.level, 30) - 1) * 85 : 400;
  const L = Math.max(1, Math.min(MAX_LEVEL, 1 + Math.floor((oldRating - 400) / 14)));
  const row: Row = { user_id: id, points: cum(L), streak: 0, best_streak: 0, day: "", day_count: 0, hardest: 0, prestige: 0 };
  await run("INSERT INTO puzzle_points (user_id, points, streak, best_streak, day, day_count, hardest, prestige, updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING",
    [id, row.points, 0, 0, "", 0, 0, 0, Date.now()]);
  return row;
}

export function view(r: Row) {
  const level = levelOf(r.points);
  return {
    points: r.points, level, tier: tierOf(level), tierLevel: ((level - 1) % LEVELS_PER_TIER) + 1,
    levelPoints: r.points - cum(level), levelNeed: need(level), target: target(level),
    streak: r.streak, bestStreak: r.best_streak, dayCount: r.day === today() ? r.day_count : 0, hardest: r.hardest, prestige: r.prestige,
  };
}

export const getPathState = async (id: number) => view(await load(id));

export async function reportPath(id: number, puzzleId: string, solved: boolean) {
  const pr = puzzleRating(puzzleId);
  if (!pr) return { error: "Unknown puzzle", status: 400 };
  const r = await load(id);
  const before = levelOf(r.points);
  const diff = classify(pr, before);
  if (!diff) return { error: "That puzzle isn't part of your current level", status: 400 };
  // Each puzzle counts once: replaying the same result can't farm points.
  const ins = await run("INSERT INTO path_puzzles (user_id, puzzle_id, solved, created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING", [id, puzzleId, solved ? 1 : 0, Date.now()]);
  if (!ins.rowsAffected) return { error: "This puzzle was already counted", status: 409 };

  const bonuses: { label: string; points: number }[] = [];
  let gained = 0;
  const day = today();
  if (r.day !== day) { r.day = day; r.day_count = 0; }
  if (solved) {
    const t = tierOf(before);
    gained = BASE[diff](t);
    r.streak += 1;
    r.best_streak = Math.max(r.best_streak, r.streak);
    if (r.streak >= 2) bonuses.push({ label: `Streak of ${r.streak}`, points: Math.min(r.streak, 12) * 2 });
    r.day_count += 1;
    if (r.day_count === 3) bonuses.push({ label: "Daily bonus: 3 solved today", points: 25 + 5 * t });
    if (r.hardest > 0 && pr > r.hardest) bonuses.push({ label: `Hardest puzzle yet (${pr})`, points: 20 });
    if (pr > r.hardest) r.hardest = pr;
    gained += bonuses.reduce((s, b) => s + b.points, 0);
  } else {
    r.streak = 0;
  }
  r.points += gained;
  let prestiged = false;
  const end = cum(MAX_LEVEL + 1);
  if (r.points >= end) { r.points -= end; r.prestige += 1; prestiged = true; }
  await run("UPDATE puzzle_points SET points=?, streak=?, best_streak=?, day=?, day_count=?, hardest=?, prestige=?, updated_at=? WHERE user_id=?",
    [r.points, r.streak, r.best_streak, r.day, r.day_count, r.hardest, r.prestige, Date.now(), id]);
  const after = levelOf(r.points);
  return { ...view(r), gained, difficulty: diff, bonuses, levelUp: prestiged || after > before, tierUp: prestiged || tierOf(after) > tierOf(before), prestiged };
}

export async function deletePath(id: number) {
  await run("DELETE FROM puzzle_points WHERE user_id=?", [id]);
  await run("DELETE FROM path_puzzles WHERE user_id=?", [id]);
}
export async function exportPath(id: number) {
  return { points: await get("SELECT points, streak, best_streak, hardest, prestige, updated_at FROM puzzle_points WHERE user_id=?", [id]) || null,
    puzzles: await all("SELECT puzzle_id, solved, created_at FROM path_puzzles WHERE user_id=?", [id]) };
}
