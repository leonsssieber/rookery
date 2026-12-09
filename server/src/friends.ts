// Friends: requests, accepted friendships, and matching through chess.com usernames.
// chess.com's public API has no friends list, so users type their chess.com friends'
// usernames themselves. Those names are only matched against *verified* chess.com links,
// and a one-sided match only sends a friend request: nobody can force a friendship.
import { all, get, run } from "./db.js";
import { isOnline, notifyUser } from "./socket.js";

export type Relation = "self" | "friends" | "outgoing" | "incoming" | "none" | "blocked";

const pair = (a: number, b: number) => (a < b ? [a, b] : [b, a]);

export async function areFriends(a: number, b: number) {
  if (a < 0 || b < 0) return false;
  const [x, y] = pair(a, b);
  return !!(await get("SELECT 1 FROM friendships WHERE a=? AND b=?", [x, y]));
}

async function blockedEither(a: number, b: number) {
  return !!(await get("SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)", [a, b, b, a]));
}

export async function relation(me: number, other: number): Promise<Relation> {
  if (me === other) return "self";
  if (await blockedEither(me, other)) return "blocked";
  if (await areFriends(me, other)) return "friends";
  if (await get("SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?", [me, other])) return "outgoing";
  if (await get("SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?", [other, me])) return "incoming";
  return "none";
}

async function makeFriends(a: number, b: number) {
  const [x, y] = pair(a, b);
  await run("INSERT OR IGNORE INTO friendships (a, b, created_at) VALUES (?,?,?)", [x, y, Date.now()]);
  await run("DELETE FROM friend_requests WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)", [a, b, b, a]);
  notifyUser(a, "friends:update"); notifyUser(b, "friends:update");
}

/** Send a request, or accept if the other side already asked. */
export async function sendRequest(me: number, other: number, via: "site" | "chesscom" = "site"): Promise<{ ok: true; relation: Relation } | { error: string }> {
  const rel = await relation(me, other);
  if (rel === "self") return { error: "That's you" };
  if (rel === "blocked") return { error: "You can't add this player" };
  if (rel === "friends" || rel === "outgoing") return { ok: true, relation: rel };
  if (rel === "incoming") { await makeFriends(me, other); return { ok: true, relation: "friends" }; }
  const pending = await get<any>("SELECT COUNT(*) AS n FROM friend_requests WHERE from_id=?", [me]);
  if (Number(pending?.n || 0) >= 100) return { error: "You have too many open friend requests" };
  await run("INSERT OR IGNORE INTO friend_requests (from_id, to_id, via, created_at) VALUES (?,?,?,?)", [me, other, via, Date.now()]);
  notifyUser(other, "friends:update");
  return { ok: true, relation: "outgoing" };
}

export async function acceptRequest(me: number, from: number) {
  if (!(await get("SELECT 1 FROM friend_requests WHERE from_id=? AND to_id=?", [from, me]))) return { error: "No request from this player" };
  await makeFriends(me, from);
  return { ok: true, relation: "friends" as Relation };
}

/** Decline an incoming request, cancel an outgoing one, or end a friendship. */
export async function removeRelation(me: number, other: number) {
  const [x, y] = pair(me, other);
  await run("DELETE FROM friendships WHERE a=? AND b=?", [x, y]);
  await run("DELETE FROM friend_requests WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)", [me, other, other, me]);
  notifyUser(other, "friends:update");
  return { ok: true, relation: "none" as Relation };
}

/** Called when someone blocks someone: blocking always wins over friendship. */
export const dropOnBlock = (me: number, other: number) => removeRelation(me, other);

export async function listFriends(me: number) {
  const friends = await all<any>(
    `SELECT u.id, u.username, u.country, f.created_at,
       (SELECT ROUND(rating) FROM ratings WHERE user_id=u.id AND category='blitz') AS blitz,
       (SELECT ROUND(rating) FROM ratings WHERE user_id=u.id AND category='rapid') AS rapid
     FROM friendships f JOIN users u ON u.id = CASE WHEN f.a=?1 THEN f.b ELSE f.a END
     WHERE f.a=?1 OR f.b=?1 ORDER BY u.username COLLATE NOCASE`,
    [me],
  );
  const incoming = await all<any>("SELECT u.id, u.username, r.via, r.created_at FROM friend_requests r JOIN users u ON u.id=r.from_id WHERE r.to_id=? ORDER BY r.created_at DESC", [me]);
  const outgoing = await all<any>("SELECT u.id, u.username, r.via, r.created_at FROM friend_requests r JOIN users u ON u.id=r.to_id WHERE r.from_id=? ORDER BY r.created_at DESC", [me]);
  const rating = (v: any) => (v === null || v === undefined ? 1500 : Number(v));
  return {
    friends: friends.map((f) => ({ username: f.username, country: f.country, since: Number(f.created_at), blitz: rating(f.blitz), rapid: rating(f.rapid), online: isOnline(Number(f.id)) }))
      .sort((a, b) => Number(b.online) - Number(a.online)),
    incoming: incoming.map((r) => ({ username: r.username, via: r.via, at: Number(r.created_at) })),
    outgoing: outgoing.map((r) => ({ username: r.username, via: r.via, at: Number(r.created_at) })),
  };
}

export async function incomingCount(me: number) {
  const r = await get<any>("SELECT COUNT(*) AS n FROM friend_requests WHERE to_id=?", [me]);
  return Number(r?.n || 0);
}

// ---------- chess.com ----------

const ccName = (s: string) => {
  const v = String(s || "").trim().toLowerCase().replace(/^@/, "").replace(/^https?:\/\/(www\.)?chess\.com\/member\//, "");
  return /^[a-z0-9_-]{2,30}$/.test(v) ? v : null;
};

export async function getChesscomFriends(me: number) {
  return (await all<any>("SELECT cc_username FROM chesscom_friends WHERE user_id=? ORDER BY cc_username", [me])).map((r) => r.cc_username as string);
}

/** Replace the user's list of chess.com friends, then match it against verified links. */
export async function setChesscomFriends(me: number, names: unknown) {
  const list = [...new Set((Array.isArray(names) ? names : String(names || "").split(/[\s,;]+/)).map((n) => ccName(String(n))).filter(Boolean) as string[])].slice(0, 300);
  await run("DELETE FROM chesscom_friends WHERE user_id=?", [me]);
  for (const n of list) await run("INSERT OR IGNORE INTO chesscom_friends (user_id, cc_username) VALUES (?,?)", [me, n]);
  const matched = await matchChesscom(me);
  return { ok: true, saved: list.length, matched };
}

/** For each verified Rookery player in my chess.com list: become friends if they listed me too, otherwise send them a request. */
async function matchChesscom(me: number) {
  const mine = await get<any>("SELECT chesscom_username, chesscom_verified FROM users WHERE id=?", [me]);
  const myCc = mine && Number(mine.chesscom_verified) ? String(mine.chesscom_username) : null;
  const hits = await all<any>(
    "SELECT u.id FROM chesscom_friends c JOIN users u ON u.chesscom_username=c.cc_username AND u.chesscom_verified=1 WHERE c.user_id=? AND u.id<>?",
    [me, me],
  );
  let n = 0;
  for (const h of hits) {
    const other = Number(h.id);
    const listedMe = myCc && (await get("SELECT 1 FROM chesscom_friends WHERE user_id=? AND cc_username=?", [other, myCc]));
    if (listedMe) { if (!(await blockedEither(me, other))) await makeFriends(me, other); }
    else await sendRequest(me, other, "chesscom");
    n++;
  }
  return n;
}

/** Run after a user verified their chess.com account: everyone who listed them gets matched. */
export async function onChesscomVerified(userId: number) {
  const me = await get<any>("SELECT chesscom_username FROM users WHERE id=?", [userId]);
  if (!me?.chesscom_username) return;
  const listers = await all<any>("SELECT user_id FROM chesscom_friends WHERE cc_username=? AND user_id<>?", [me.chesscom_username, userId]);
  for (const l of listers) await matchChesscom(Number(l.user_id));
  await matchChesscom(userId);
}

/** Verified Rookery players you met in your imported chess.com games, who aren't friends yet. */
export async function chesscomSuggestions(me: number) {
  const mine = await get<any>("SELECT chesscom_username FROM users WHERE id=?", [me]);
  const myCc = String(mine?.chesscom_username || "").toLowerCase();
  if (!myCc) return [];
  const rows = await all<any>(
    `SELECT u.id, u.username, COUNT(*) AS games FROM games g
       JOIN users u ON u.chesscom_verified=1 AND u.id<>?1
        AND u.chesscom_username = LOWER(CASE WHEN LOWER(g.white_name)=?2 THEN g.black_name ELSE g.white_name END)
     WHERE g.owner_id=?1 AND g.source='chesscom'
     GROUP BY u.id ORDER BY games DESC LIMIT 20`,
    [me, myCc],
  );
  const out = [];
  for (const r of rows) if ((await relation(me, Number(r.id))) === "none") out.push({ username: r.username as string, games: Number(r.games) });
  return out;
}
