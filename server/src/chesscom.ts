// Import from the chess.com *public* API (https://www.chess.com/news/view/published-data-api).
// Read-only, public data only, requested one at a time and cached in our DB.
// A typed username proves nothing, so imported ratings are shown as "linked"
// and can only seed a *provisional* rating once the user verified ownership
// by putting a code into their chess.com profile's "Location" field.
import { randomBytes } from "node:crypto";
import { all, get, run } from "./db.js";
import { onChesscomVerified } from "./friends.js";
import { saveRating, type Category } from "./users.js";

const BASE = "https://api.chess.com/pub";
const UA = "Rookery-OpenSourceChess/1.0 (open-source chess app; profile import)";

let queue: Promise<unknown> = Promise.resolve();
/** Serialize all requests to chess.com (their API asks for serial access). */
function fetchJson(url: string): Promise<any> {
  const p = queue.then(async () => {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (r.status === 404) return null;
    if (r.status === 429) throw new Error("chess.com is rate limiting us, please try again in a minute");
    if (!r.ok) throw new Error(`chess.com responded with ${r.status}`);
    return r.json();
  });
  queue = p.catch(() => undefined);
  return p;
}

function cleanUsername(u: string) {
  const s = String(u || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(s)) return null;
  return s;
}

export async function startLink(userId: number, chesscomUsername: string) {
  const u = cleanUsername(chesscomUsername);
  if (!u) return { error: "That doesn't look like a chess.com username" };
  const profile = await fetchJson(`${BASE}/player/${u}`);
  if (!profile) return { error: "No chess.com player with that username" };
  const code = "ROOK-" + randomBytes(3).toString("hex").toUpperCase();
  // A new link starts from scratch: old imported data must never count for the new username.
  await run("DELETE FROM games WHERE owner_id=? AND source='chesscom'", [userId]);
  await run("UPDATE users SET chesscom_username=?, chesscom_verified=0, chesscom_code=?, chesscom_data=NULL, chesscom_imported_at=NULL WHERE id=?", [u, code, userId]);
  return { ok: true, username: u, code };
}

export async function verifyLink(userId: number) {
  const row = await get<any>("SELECT chesscom_username, chesscom_code FROM users WHERE id=?", [userId]);
  if (!row?.chesscom_username || !row?.chesscom_code) return { error: "Link a chess.com username first" };
  const profile = await fetchJson(`${BASE}/player/${row.chesscom_username}`);
  const location = String(profile?.location || "");
  if (!location.toUpperCase().includes(row.chesscom_code)) {
    return { error: `We couldn't find ${row.chesscom_code} in the Location field of your chess.com profile yet. It can take a few minutes for chess.com to update.` };
  }
  await run("UPDATE users SET chesscom_verified=1 WHERE id=?", [userId]);
  // Players who listed this chess.com account as a friend get matched now.
  await onChesscomVerified(userId).catch((e) => console.error("chess.com friend matching failed", e));
  return { ok: true };
}

export async function importData(userId: number, maxMonths = 3) {
  const row = await get<any>("SELECT chesscom_username, chesscom_verified FROM users WHERE id=?", [userId]);
  if (!row?.chesscom_username) return { error: "Link a chess.com username first" };
  const u = row.chesscom_username as string;
  const [profile, stats, archives] = await Promise.all([
    fetchJson(`${BASE}/player/${u}`),
    fetchJson(`${BASE}/player/${u}/stats`),
    fetchJson(`${BASE}/player/${u}/games/archives`),
  ]);
  if (!profile) return { error: "chess.com player not found" };

  const ratings: Record<string, { rating: number; best?: number; record?: any }> = {};
  for (const key of ["chess_bullet", "chess_blitz", "chess_rapid", "chess_daily"]) {
    const s = stats?.[key];
    if (s?.last?.rating) ratings[key.replace("chess_", "")] = { rating: s.last.rating, best: s.best?.rating, record: s.record };
  }
  if (stats?.tactics?.highest?.rating) ratings.puzzle = { rating: stats.tactics.highest.rating };

  const summary = {
    username: u,
    country: typeof profile.country === "string" ? profile.country.split("/").pop() : null,
    title: profile.title || null,
    joined: profile.joined || null,
    url: profile.url || `https://www.chess.com/member/${u}`,
    ratings,
  };

  // Games: newest months first
  const months: string[] = (archives?.archives || []).slice(-maxMonths).reverse();
  let imported = 0;
  for (const m of months) {
    if (!m.startsWith(`${BASE}/player/`)) continue;
    const data = await fetchJson(m);
    for (const g of data?.games || []) {
      if (!g.pgn || g.rules !== "chess") continue;
      const id = "cc-" + String(g.uuid || g.url).replace(/[^a-zA-Z0-9-]/g, "").slice(-40);
      const resW = g.white?.result === "win" ? "1-0" : g.black?.result === "win" ? "0-1" : "1/2-1/2";
      // chess.com stores how the *other* side's game ended (e.g. "resigned", "checkmated", "agreed")
      const term = resW === "1-0" ? g.black?.result : g.white?.result;
      const tc = String(g.time_control || "-");
      const cat = g.time_class === "daily" ? "classical" : g.time_class || "blitz";
      const r = await run(
        `INSERT OR IGNORE INTO games (id, source, owner_id, white_name, black_name, white_rating, black_rating, time_control, category,
           rated, result, termination, pgn, started_at, ended_at)
         VALUES (?, 'chesscom', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, userId, g.white?.username || "?", g.black?.username || "?", g.white?.rating || null, g.black?.rating || null,
          tc, cat, g.rated ? 1 : 0, resW, term || "", g.pgn, (g.start_time || g.end_time || 0) * 1000, (g.end_time || 0) * 1000],
      );
      imported += r.rowsAffected;
    }
  }

  await run("UPDATE users SET chesscom_data=?, chesscom_imported_at=? WHERE id=?", [JSON.stringify(summary), Date.now(), userId]);
  return { ok: true, summary, imported, verified: !!Number(row.chesscom_verified) };
}

/** Seed provisional ratings from chess.com. Only verified, and only for categories without rated games here yet. */
export async function seedRatings(userId: number) {
  const row = await get<any>("SELECT chesscom_username, chesscom_verified, chesscom_data FROM users WHERE id=?", [userId]);
  if (!row || !Number(row.chesscom_verified)) return { error: "Verify your chess.com account first" };
  const data = row.chesscom_data ? JSON.parse(row.chesscom_data) : null;
  if (!data || data.username !== row.chesscom_username) return { error: "Import your chess.com data first" };
  const existing = await all<any>("SELECT category, games FROM ratings WHERE user_id=?", [userId]);
  const seeded: string[] = [];
  // Daily (correspondence) ratings don't translate to classical over-the-board play, so they're not used.
  const map: Record<string, Category> = { bullet: "bullet", blitz: "blitz", rapid: "rapid", puzzle: "puzzle" };
  for (const [k, cat] of Object.entries(map)) {
    const r = data.ratings?.[k]?.rating;
    if (!r) continue;
    if (existing.some((e) => e.category === cat && Number(e.games) > 0)) continue;
    // RD 150 = provisional: it will adjust quickly to this site's rating pool.
    await saveRating(userId, cat, { rating: Math.max(100, Math.min(3300, r)), rd: 150, vol: 0.06 }, false);
    seeded.push(cat);
  }
  return { ok: true, seeded };
}
