import { all, get, run } from "./db.js";
import { DEFAULT_RATING, type Rating } from "./glicko.js";

export const CATEGORIES = ["bullet", "blitz", "rapid", "classical", "puzzle"] as const;
export type Category = (typeof CATEGORIES)[number];

export function categoryFor(initialSec: number, incSec: number): Exclude<Category, "puzzle"> {
  // Same estimate many sites use: initial time + 40 moves of increment.
  const est = initialSec + 40 * incSec;
  if (est < 180) return "bullet";
  if (est < 600) return "blitz";
  if (est < 1800) return "rapid";
  return "classical";
}

export async function getRating(userId: number, category: Category): Promise<Rating & { games: number }> {
  const r = await get<any>("SELECT rating, rd, vol, games FROM ratings WHERE user_id=? AND category=?", [userId, category]);
  if (!r) return { ...DEFAULT_RATING, games: 0 };
  return { rating: Number(r.rating), rd: Number(r.rd), vol: Number(r.vol), games: Number(r.games) };
}

export async function saveRating(userId: number, category: Category, r: Rating, addGame = true) {
  await run(
    `INSERT INTO ratings (user_id, category, rating, rd, vol, games, best) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(user_id, category) DO UPDATE SET rating=excluded.rating, rd=excluded.rd, vol=excluded.vol,
       games=ratings.games + ?, best=MAX(COALESCE(ratings.best,0), excluded.rating)`,
    [userId, category, r.rating, r.rd, r.vol, addGame ? 1 : 0, r.rating, addGame ? 1 : 0],
  );
}

export async function allRatings(userId: number) {
  const rows = await all<any>("SELECT category, rating, rd, games, best FROM ratings WHERE user_id=?", [userId]);
  const out: Record<string, { rating: number; rd: number; games: number; best: number; provisional: boolean }> = {};
  for (const c of CATEGORIES) {
    const r = rows.find((x) => x.category === c);
    const rating = r ? Math.round(Number(r.rating)) : DEFAULT_RATING.rating;
    const rd = r ? Number(r.rd) : DEFAULT_RATING.rd;
    out[c] = { rating, rd: Math.round(rd), games: r ? Number(r.games) : 0, best: r?.best ? Math.round(Number(r.best)) : rating, provisional: rd > 110 };
  }
  return out;
}

// ---- Username rules (usernames are user-generated content, so filter them) ----
const RESERVED = ["admin", "administrator", "moderator", "mod", "support", "system", "staff", "official", "root", "guest", "anonymous", "deleted", "stockfish", "computer", "bot"];
// Small built-in list of offensive fragments. Extend as needed.
const BLOCKED = ["nigg", "fagg", "retard", "hitler", "nazi", "rape", "cunt", "whore", "slut", "kike", "spic", "chink", "paki", "tranny"];

/** Rejects text containing the blocked words (used for bios). */
export function isOffensive(text: string) {
  const lower = text.toLowerCase();
  const squashed = lower.replace(/[^a-z0-9]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e");
  return BLOCKED.some((b) => squashed.includes(b) || lower.includes(b));
}

export function validateUsername(name: string): string | null {
  if (!/^[A-Za-z0-9_-]{3,20}$/.test(name)) return "Username must be 3–20 characters: letters, numbers, _ or -";
  const lower = name.toLowerCase();
  if (RESERVED.includes(lower) || lower.startsWith("guest")) return "This username is reserved";
  const squashed = lower.replace(/[^a-z]/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e");
  if (BLOCKED.some((b) => squashed.includes(b) || lower.includes(b))) return "This username is not allowed";
  return null;
}

export async function publicProfile(username: string) {
  const u = await get<any>(
    "SELECT id, username, bio, country, created_at, chesscom_username, chesscom_verified, chesscom_data, chesscom_imported_at FROM users WHERE username=?",
    [username],
  );
  if (!u) return null;
  const counts = await get<any>(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN (white_id=?1 AND result='1-0') OR (black_id=?1 AND result='0-1') THEN 1 ELSE 0 END) AS wins,
       SUM(CASE WHEN result='1/2-1/2' THEN 1 ELSE 0 END) AS draws
     FROM games WHERE source='live' AND (white_id=?1 OR black_id=?1)`,
    [Number(u.id)],
  );
  const total = Number(counts?.total || 0), wins = Number(counts?.wins || 0), draws = Number(counts?.draws || 0);
  return {
    id: Number(u.id),
    username: u.username as string,
    bio: u.bio as string,
    country: u.country as string,
    createdAt: Number(u.created_at),
    ratings: await allRatings(Number(u.id)),
    stats: { total, wins, draws, losses: total - wins - draws },
    chesscom: u.chesscom_username
      ? {
          username: u.chesscom_username as string,
          verified: !!Number(u.chesscom_verified),
          importedAt: u.chesscom_imported_at ? Number(u.chesscom_imported_at) : null,
          data: u.chesscom_data ? JSON.parse(u.chesscom_data) : null,
          // (only username, title, country, ratings – no real name or photo)
        }
      : null,
  };
}
