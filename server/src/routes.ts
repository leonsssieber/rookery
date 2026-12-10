import express, { type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { changePassword, checkPassword, guestIdentity, login, register, requireUser, signToken, type Identity } from "./auth.js";
import { importData, seedRatings, startLink, verifyLink } from "./chesscom.js";
import { all, get, run } from "./db.js";
import type { GameManager } from "./games.js";
import { updateRating } from "./glicko.js";
import { acceptRequest, chesscomSuggestions, dropOnBlock, getChesscomFriends, incomingCount, listFriends, relation, removeRelation, sendRequest, setChesscomFriends } from "./friends.js";
import { duelPuzzles, puzzleRating } from "./puzzles.js";
import { deletePath, exportPath, getPathState, reportPath } from "./path.js";
import { CATEGORIES, getRating, isOffensive, publicProfile, saveRating } from "./users.js";

const me = (req: Request) => (req as any).user as Identity;
const wrap = (fn: (req: Request, res: Response) => Promise<any>) => (req: Request, res: Response) =>
  fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e?.message || "Server error" }); });

export function apiRouter(manager: GameManager) {
  const r = express.Router();
  r.use(express.json({ limit: "200kb" }));

  const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts, try again later" } });
  const importLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 15, message: { error: "Too many imports, try again later" } });

  r.get("/health", (_req, res) => res.json({ ok: true }));

  // ---------- Auth ----------
  r.post("/auth/register", authLimiter, wrap(async (req, res) => {
    const out = await register(String(req.body?.username || ""), req.body?.password);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/auth/login", authLimiter, wrap(async (req, res) => {
    const out = await login(req.body?.username, req.body?.password);
    res.status("error" in out ? 401 : 200).json(out);
  }));
  r.post("/auth/guest", (_req, res) => {
    const g = guestIdentity();
    res.json({ token: signToken(g), user: g });
  });

  // ---------- Me ----------
  r.get("/me", requireUser, wrap(async (req, res) => {
    const p = await publicProfile(me(req).username);
    if (!p) return res.status(401).json({ error: "Account not found" });
    const cc = await get<any>("SELECT chesscom_code FROM users WHERE id=?", [p.id]);
    res.json({ ...p, chesscomCode: cc?.chesscom_code || null });
  }));
  r.patch("/me", requireUser, wrap(async (req, res) => {
    const bio = String(req.body?.bio ?? "").slice(0, 300);
    if (isOffensive(bio)) return res.status(400).json({ error: "Your bio contains words that aren't allowed" });
    const country = String(req.body?.country ?? "").slice(0, 2).toUpperCase().replace(/[^A-Z]/g, "");
    await run("UPDATE users SET bio=?, country=? WHERE id=?", [bio, country, me(req).id]);
    res.json({ ok: true });
  }));
  r.post("/me/password", requireUser, authLimiter, wrap(async (req, res) => {
    if (!(await checkPassword(me(req).id, req.body?.currentPassword))) return res.status(400).json({ error: "Current password is wrong" });
    res.json(await changePassword(me(req).id, req.body?.newPassword));
  }));
  // Data export (GDPR art. 20)
  r.get("/me/export", requireUser, wrap(async (req, res) => {
    const id = me(req).id;
    const user = await get<any>("SELECT id, username, bio, country, created_at, chesscom_username, chesscom_verified, chesscom_data FROM users WHERE id=?", [id]);
    const ratings = await all("SELECT * FROM ratings WHERE user_id=?", [id]);
    const games = await all("SELECT * FROM games WHERE white_id=? OR black_id=? OR owner_id=?", [id, id, id]);
    const puzzles = await all("SELECT puzzle_id, solved, rating_after, created_at FROM puzzle_attempts WHERE user_id=?", [id]);
    res.setHeader("Content-Disposition", `attachment; filename="${user.username}-data.json"`);
    const friends = await listFriends(id);
    const chesscomFriends = await getChesscomFriends(id);
    const puzzlePath = await get("SELECT level, step, updated_at FROM puzzle_path WHERE user_id=?", [id]);
    const puzzlePoints = await exportPath(id);
    res.json({ exportedAt: new Date().toISOString(), user, ratings, games, puzzles, puzzlePath: puzzlePath || null, puzzlePoints,
      friends: { friends: friends.friends.map((f) => ({ username: f.username, since: f.since })), incoming: friends.incoming, outgoing: friends.outgoing, chesscomFriends } });
  }));
  // Account deletion (required by the App Store and GDPR)
  r.delete("/me", requireUser, authLimiter, wrap(async (req, res) => {
    const id = me(req).id;
    if (!(await checkPassword(id, req.body?.password))) return res.status(400).json({ error: "Password is wrong" });
    await run("DELETE FROM ratings WHERE user_id=?", [id]);
    await run("DELETE FROM puzzle_attempts WHERE user_id=?", [id]);
    await run("DELETE FROM blocks WHERE user_id=? OR blocked_id=?", [id, id]);
    await run("DELETE FROM friendships WHERE a=? OR b=?", [id, id]);
    await run("DELETE FROM friend_requests WHERE from_id=? OR to_id=?", [id, id]);
    await run("DELETE FROM chesscom_friends WHERE user_id=?", [id]);
    await run("DELETE FROM puzzle_path WHERE user_id=?", [id]);
    await deletePath(id);
    await run("DELETE FROM reports WHERE reporter_id=?", [id]);
    await run("DELETE FROM games WHERE owner_id=?", [id]); // imported + computer games
    // Opponents keep their games, but our name is removed.
    await run("UPDATE games SET white_id=NULL, white_name='[deleted]' WHERE white_id=?", [id]);
    await run("UPDATE games SET black_id=NULL, black_name='[deleted]' WHERE black_id=?", [id]);
    await run("DELETE FROM users WHERE id=?", [id]);
    res.json({ ok: true });
  }));

  // ---------- Users ----------
  r.get("/users/:name", wrap(async (req, res) => {
    const p = await publicProfile(String(req.params.name));
    if (!p) return res.status(404).json({ error: "User not found" });
    res.json(p);
  }));
  r.get("/users/:name/games", wrap(async (req, res) => {
    const u = await get<any>("SELECT id FROM users WHERE username=?", [String(req.params.name)]);
    if (!u) return res.status(404).json({ error: "User not found" });
    const id = Number(u.id);
    const source = String(req.query.source || "live");
    const page = Math.max(0, Number(req.query.page || 0));
    const cols = "id, source, white_name, black_name, white_rating, black_rating, white_diff, black_diff, time_control, category, rated, result, termination, ended_at";
    const rows = source === "live"
      ? await all(`SELECT ${cols} FROM games WHERE source='live' AND (white_id=? OR black_id=?) ORDER BY ended_at DESC LIMIT 30 OFFSET ?`, [id, id, page * 30])
      : await all(`SELECT ${cols} FROM games WHERE source=? AND owner_id=? ORDER BY ended_at DESC LIMIT 30 OFFSET ?`, [source, id, page * 30]);
    res.json({ games: rows });
  }));
  r.get("/users/:name/rating-history", wrap(async (req, res) => {
    const u = await get<any>("SELECT id FROM users WHERE username=?", [String(req.params.name)]);
    if (!u) return res.status(404).json({ error: "User not found" });
    const id = Number(u.id);
    const rows = await all<any>(
      `SELECT category, ended_at, CASE WHEN white_id=?1 THEN white_rating + COALESCE(white_diff,0) ELSE black_rating + COALESCE(black_diff,0) END AS rating
       FROM games WHERE source='live' AND rated=1 AND (white_id=?1 OR black_id=?1) ORDER BY ended_at ASC LIMIT 2000`,
      [id],
    );
    const puzzles = await all<any>("SELECT 'puzzle' AS category, created_at AS ended_at, rating_after AS rating FROM puzzle_attempts WHERE user_id=? ORDER BY created_at ASC LIMIT 2000", [id]);
    res.json({ points: [...rows, ...puzzles] });
  }));

  // Your own games with moves, for the Insights page (live, vs computer and imported chess.com games).
  r.get("/me/insights", requireUser, wrap(async (req, res) => {
    const id = me(req).id;
    const u = await get<any>("SELECT username, chesscom_username FROM users WHERE id=?", [id]);
    const rows = await all<any>(
      `SELECT id, source, white_id, white_name, black_name, white_rating, black_rating, white_diff, black_diff, category, rated, result, termination, pgn, ended_at
       FROM games WHERE (source='live' AND (white_id=?1 OR black_id=?1)) OR (source<>'live' AND owner_id=?1) ORDER BY ended_at DESC LIMIT 1500`, [id]);
    const cc = String(u?.chesscom_username || "").toLowerCase();
    const games = rows.map((g) => {
      const you = g.source === "live" ? (Number(g.white_id) === id ? "w" : "b")
        : g.source === "chesscom" ? (String(g.white_name).toLowerCase() === cc ? "w" : "b")
        : (g.white_name === u?.username ? "w" : "b");
      const { white_id, ...rest } = g;
      return { ...rest, you };
    });
    res.json({ games });
  }));

  // Puzzles for a Puzzle Duel against the computer (online duels get theirs over the socket).
  r.get("/duel/puzzles", (_req, res) => { res.json({ puzzles: duelPuzzles() }); });

  r.get("/leaderboard", wrap(async (req, res) => {
    const cat = CATEGORIES.includes(req.query.category as any) ? String(req.query.category) : "blitz";
    const rows = await all(
      "SELECT u.username, u.country, r.rating, r.games FROM ratings r JOIN users u ON u.id=r.user_id WHERE r.category=? AND r.rd < 110 AND r.games >= 5 ORDER BY r.rating DESC LIMIT 100",
      [cat],
    );
    res.json({ category: cat, players: rows });
  }));

  // ---------- Games ----------
  r.get("/games/live", (_req, res) => {
    const games = [...manager.games.values()].filter((g) => !g.end && g.moves.length > 0).slice(0, 30)
      .map((g) => ({ id: g.id, white: g.white.username, black: g.black.username, whiteRating: g.white.rating, blackRating: g.black.rating, tc: g.tc, fen: g.chess.fen() }));
    res.json({ games });
  });
  r.get("/games/:id", wrap(async (req, res) => {
    const id = String(req.params.id);
    const live = manager.games.get(id);
    if (live && !live.end) return res.json({ live: true, id });
    const g = await get("SELECT * FROM games WHERE id=?", [id]);
    if (!g) return res.status(404).json({ error: "Game not found" });
    res.json({ live: false, game: g });
  }));
  // Save a finished game against the computer to the user's history
  r.post("/games/computer", requireUser, wrap(async (req, res) => {
    const u = me(req);
    const { pgn, result, color, level } = req.body || {};
    if (typeof pgn !== "string" || pgn.length > 50_000 || !["1-0", "0-1", "1/2-1/2"].includes(result)) return res.status(400).json({ error: "Invalid game" });
    const bot = `Computer (level ${Number(level) || "?"})`;
    const id = "c-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    await run(
      `INSERT INTO games (id, source, owner_id, white_name, black_name, time_control, category, rated, result, termination, pgn, started_at, ended_at)
       VALUES (?, 'computer', ?, ?, ?, '-', 'computer', 0, ?, '', ?, ?, ?)`,
      [id, u.id, color === "b" ? bot : u.username, color === "b" ? u.username : bot, result, pgn, Date.now(), Date.now()],
    );
    res.json({ ok: true, id });
  }));

  // ---------- Puzzles ----------
  r.post("/puzzles/result", requireUser, wrap(async (req, res) => {
    const u = me(req);
    const puzzleId = String(req.body?.puzzleId || "").slice(0, 32);
    const pRating = puzzleRating(puzzleId); // from our own files, never from the client
    const solved = !!req.body?.solved;
    if (!pRating) return res.status(400).json({ error: "Unknown puzzle" });
    const cur = await getRating(u.id, "puzzle");
    // Only the first attempt at a puzzle is rated, so puzzles can't be farmed.
    const seen = await get("SELECT 1 FROM puzzle_attempts WHERE user_id=? AND puzzle_id=?", [u.id, puzzleId]);
    if (seen) return res.json({ rating: Math.round(cur.rating), diff: 0, rated: false });
    const next = updateRating(cur, { rating: pRating, rd: 80, vol: 0.06 }, solved ? 1 : 0);
    await saveRating(u.id, "puzzle", next);
    await run("INSERT INTO puzzle_attempts (user_id, puzzle_id, solved, rating_after, created_at) VALUES (?,?,?,?,?)", [u.id, puzzleId, solved ? 1 : 0, Math.round(next.rating), Date.now()]);
    res.json({ rating: Math.round(next.rating), diff: Math.round(next.rating) - Math.round(cur.rating), rated: true });
  }));
  r.get("/puzzles/stats", requireUser, wrap(async (req, res) => {
    const u = me(req);
    const s = await get<any>("SELECT COUNT(*) AS total, SUM(solved) AS solved FROM puzzle_attempts WHERE user_id=?", [u.id]);
    const r2 = await getRating(u.id, "puzzle");
    res.json({ rating: Math.round(r2.rating), total: Number(s?.total || 0), solved: Number(s?.solved || 0) });
  }));

  // Puzzle path: points, tiers and levels (rules in path.ts, guest copy in client/src/lib/path.ts).
  r.get("/puzzles/path", requireUser, wrap(async (req, res) => res.json(await getPathState(me(req).id))));
  r.post("/puzzles/path", requireUser, wrap(async (req, res) => {
    const out = await reportPath(me(req).id, String(req.body?.puzzleId || "").slice(0, 32), !!req.body?.solved);
    if ("error" in out) return res.status(out.status ?? 400).json({ error: out.error });
    res.json(out);
  }));

  // ---------- chess.com import ----------
  r.post("/import/chesscom/link", requireUser, importLimiter, wrap(async (req, res) => {
    const out = await startLink(me(req).id, req.body?.username);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/import/chesscom/verify", requireUser, importLimiter, wrap(async (req, res) => {
    const out = await verifyLink(me(req).id);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/import/chesscom/import", requireUser, importLimiter, wrap(async (req, res) => {
    const months = Math.min(12, Math.max(1, Number(req.body?.months || 3)));
    const out = await importData(me(req).id, months);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/import/chesscom/seed-ratings", requireUser, wrap(async (req, res) => {
    const out = await seedRatings(me(req).id);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.delete("/import/chesscom", requireUser, wrap(async (req, res) => {
    const id = me(req).id;
    await run("DELETE FROM games WHERE owner_id=? AND source='chesscom'", [id]);
    await run("UPDATE users SET chesscom_username=NULL, chesscom_verified=0, chesscom_code=NULL, chesscom_data=NULL, chesscom_imported_at=NULL WHERE id=?", [id]);
    res.json({ ok: true });
  }));

  // ---------- Friends ----------
  const friendLimiter = rateLimit({ windowMs: 60 * 60_000, limit: 60, message: { error: "Too many friend requests, try again later" } });
  const userId = async (name: unknown) => {
    const u = await get<any>("SELECT id FROM users WHERE username=?", [String(name || "").slice(0, 30)]);
    return u ? Number(u.id) : null;
  };
  r.get("/friends", requireUser, wrap(async (req, res) => res.json(await listFriends(me(req).id))));
  r.get("/friends/count", requireUser, wrap(async (req, res) => res.json({ incoming: await incomingCount(me(req).id) })));
  r.get("/friends/relation/:name", requireUser, wrap(async (req, res) => {
    const id = await userId(req.params.name);
    if (!id) return res.status(404).json({ error: "User not found" });
    res.json({ relation: await relation(me(req).id, id) });
  }));
  r.post("/friends/request", requireUser, friendLimiter, wrap(async (req, res) => {
    const id = await userId(req.body?.username);
    if (!id) return res.status(404).json({ error: "User not found" });
    const out = await sendRequest(me(req).id, id);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/friends/accept", requireUser, wrap(async (req, res) => {
    const id = await userId(req.body?.username);
    if (!id) return res.status(404).json({ error: "User not found" });
    const out = await acceptRequest(me(req).id, id);
    res.status("error" in out ? 400 : 200).json(out);
  }));
  r.post("/friends/remove", requireUser, wrap(async (req, res) => {
    const id = await userId(req.body?.username);
    if (!id) return res.status(404).json({ error: "User not found" });
    res.json(await removeRelation(me(req).id, id));
  }));
  r.get("/friends/chesscom", requireUser, wrap(async (req, res) => {
    res.json({ names: await getChesscomFriends(me(req).id), suggestions: await chesscomSuggestions(me(req).id) });
  }));
  r.put("/friends/chesscom", requireUser, friendLimiter, wrap(async (req, res) => res.json(await setChesscomFriends(me(req).id, req.body?.names))));
  // Find players by name (registered users only; prefix match, at most 10).
  const searchLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 300, message: { error: "Too many searches, try again later" } });
  r.get("/users-search", requireUser, searchLimiter, wrap(async (req, res) => {
    const q = String(req.query.q || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20);
    if (q.length < 2) return res.json({ users: [] });
    const rows = await all<any>("SELECT username FROM users WHERE username LIKE ? ORDER BY LENGTH(username), username LIMIT 10", [q + "%"]);
    res.json({ users: rows.map((r) => r.username) });
  }));

  // ---------- Safety: report & block ----------
  r.post("/report", requireUser, wrap(async (req, res) => {
    const target = String(req.body?.username || "").slice(0, 30);
    const reason = String(req.body?.reason || "").slice(0, 500);
    if (!target || !reason) return res.status(400).json({ error: "Missing username or reason" });
    await run("INSERT INTO reports (reporter_id, target_username, reason, created_at) VALUES (?,?,?,?)", [me(req).id, target, reason, Date.now()]);
    res.json({ ok: true });
  }));
  r.post("/block", requireUser, wrap(async (req, res) => {
    const t = await get<any>("SELECT id FROM users WHERE username=?", [String(req.body?.username || "")]);
    if (!t) return res.status(404).json({ error: "User not found" });
    if (req.body?.unblock) await run("DELETE FROM blocks WHERE user_id=? AND blocked_id=?", [me(req).id, Number(t.id)]);
    else {
      await run("INSERT OR IGNORE INTO blocks (user_id, blocked_id) VALUES (?,?)", [me(req).id, Number(t.id)]);
      await dropOnBlock(me(req).id, Number(t.id));
    }
    res.json({ ok: true });
  }));

  r.use((_req, res) => res.status(404).json({ error: "Not found" }));
  return r;
}
