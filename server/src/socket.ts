import { randomBytes } from "node:crypto";
import type { Server, Socket } from "socket.io";
import { userExists, verifyToken, type Identity } from "./auth.js";
import { all, get } from "./db.js";
import { setupDuels } from "./duel.js";
import { areFriends } from "./friends.js";
import { GameManager, PRESET_MESSAGES, type Color, type Player, type TimeControl } from "./games.js";
import { categoryFor, getRating } from "./users.js";

interface Seek { socketId: string; player: Player; tc: TimeControl; rated: boolean; since: number; key: string }
interface Challenge { id: string; from: Player; tc: TimeControl; rated: boolean; color: Color | "random"; createdAt: number; to?: string }

export const TIME_CONTROLS: TimeControl[] = [
  { initial: 60, increment: 0 }, { initial: 120, increment: 1 }, { initial: 180, increment: 0 }, { initial: 180, increment: 2 },
  { initial: 300, increment: 0 }, { initial: 300, increment: 3 }, { initial: 600, increment: 0 }, { initial: 600, increment: 5 },
  { initial: 900, increment: 10 }, { initial: 1800, increment: 0 }, { initial: 1800, increment: 20 },
];

function validTc(tc: any): TimeControl | null {
  const initial = Number(tc?.initial), increment = Number(tc?.increment);
  if (!Number.isFinite(initial) || !Number.isFinite(increment)) return null;
  if (initial < 15 || initial > 10800 || increment < 0 || increment > 180) return null;
  return { initial: Math.round(initial), increment: Math.round(increment) };
}

async function toPlayer(id: Identity, tc: TimeControl): Promise<Player> {
  if (id.guest) return { ...id, rating: 1500, provisional: false };
  const r = await getRating(id.id, categoryFor(tc.initial, tc.increment));
  // "?" only once a player has rated games here; a brand-new 1500 is shown plainly (like the profile).
  return { ...id, rating: Math.round(r.rating), provisional: r.rd > 110 && r.games > 0 };
}

// Who is connected, shared with the HTTP routes (friends' online status, notifications).
const userSockets = new Map<number, Set<string>>();
let ioRef: Server | null = null;
export const isOnline = (userId: number) => (userSockets.get(userId)?.size ?? 0) > 0;
/** Send an event to every open tab of one user. */
export function notifyUser(userId: number, event: string, data: unknown = {}) {
  if (!ioRef) return;
  for (const sid of userSockets.get(userId) || []) ioRef.to(sid).emit(event, data);
}

export function setupSockets(io: Server, siteName: string) {
  ioRef = io;
  const manager = new GameManager(io, siteName);
  const seeks = new Map<string, Seek>(); // by socket id
  const challenges = new Map<string, Challenge>();

  const lobbyStats = () => ({ online: io.engine.clientsCount, playing: [...manager.games.values()].filter((g) => !g.end).length * 2, seeking: seeks.size, duelWaiting: duels.waiting() });

  async function isBlocked(a: number, b: number) {
    if (a < 0 || b < 0) return false;
    const rows = await all("SELECT 1 FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)", [a, b, b, a]);
    return rows.length > 0;
  }

  const duels = setupDuels(io, isBlocked);

  function startGame(a: Player, b: Player, tc: TimeControl, rated: boolean, colorA?: Color) {
    const g = manager.create(a, b, tc, rated, colorA);
    for (const p of [g.white, g.black]) {
      for (const sid of userSockets.get(p.id) || []) io.to(sid).emit("game:start", { id: g.id });
    }
    return g;
  }

  // Matchmaking loop: pair seeks with the same time control; the allowed
  // rating gap widens the longer a player waits.
  let matching = false;
  setInterval(async () => {
    if (matching) return; // an earlier run is still waiting on the database
    matching = true;
    try { await matchOnce(); } finally { matching = false; }
  }, 1000);
  async function matchOnce() {
    const list = [...seeks.values()].sort((a, b) => a.since - b.since);
    const used = new Set<string>();
    for (const s of list) {
      if (used.has(s.socketId)) continue;
      const waitA = (Date.now() - s.since) / 1000;
      for (const o of list) {
        if (o === s || used.has(o.socketId) || o.key !== s.key || o.player.id === s.player.id) continue;
        const waitB = (Date.now() - o.since) / 1000;
        const range = 100 + Math.min(waitA, waitB) * 30;
        if (Math.abs(o.player.rating - s.player.rating) > range) continue;
        if (await isBlocked(s.player.id, o.player.id)) continue;
        used.add(s.socketId); used.add(o.socketId);
        seeks.delete(s.socketId); seeks.delete(o.socketId);
        startGame(s.player, o.player, s.tc, s.rated);
        break;
      }
    }
  }

  setInterval(() => {
    io.emit("lobby:stats", lobbyStats());
    const cutoff = Date.now() - 30 * 60_000;
    for (const [id, c] of challenges) if (c.createdAt < cutoff) challenges.delete(id);
  }, 5000);

  // Reject expired tokens and tokens of deleted accounts before the connection is set up.
  io.use(async (socket, next) => {
    const identity = verifyToken(socket.handshake.auth?.token);
    if (!identity || (!identity.guest && !(await userExists(identity.id).catch(() => false)))) return next(new Error("auth"));
    socket.data.identity = identity;
    next();
  });

  io.on("connection", (socket: Socket) => {
    const identity = socket.data.identity as Identity;
    if (!userSockets.has(identity.id)) userSockets.set(identity.id, new Set());
    userSockets.get(identity.id)!.add(socket.id);
    const watching = new Map<string, Color | null>(); // games this socket joined

    duels.register(socket, identity);
    socket.emit("lobby:stats", lobbyStats());
    const active = manager.activeGameOf(identity.id);
    if (active) socket.emit("game:active", { id: active.id });

    socket.on("seek:start", async ({ tc, rated }: any, ack?: Function) => {
      const t = validTc(tc);
      if (!t) return ack?.({ error: "Invalid time control" });
      if (manager.activeGameOf(identity.id)) return ack?.({ error: "Finish your current game first" });
      const isRated = !!rated && !identity.guest;
      const player = await toPlayer(identity, t);
      seeks.set(socket.id, { socketId: socket.id, player, tc: t, rated: isRated, since: Date.now(), key: `${t.initial}+${t.increment}:${isRated}` });
      ack?.({ ok: true, rated: isRated });
    });
    socket.on("seek:cancel", () => seeks.delete(socket.id));

    socket.on("challenge:create", async ({ tc, rated, color, to }: any, ack?: Function) => {
      const t = validTc(tc);
      if (!t) return ack?.({ error: "Invalid time control" });
      const c: Challenge = {
        id: randomBytes(5).toString("base64url"),
        from: await toPlayer(identity, t),
        tc: t,
        rated: !!rated && !identity.guest,
        color: color === "w" || color === "b" ? color : "random",
        createdAt: Date.now(),
        to: typeof to === "string" && to ? to.toLowerCase() : undefined,
      };
      // A challenge sent to a named player pops up for them, but only between friends (no spam from strangers).
      let target: { id: number } | undefined;
      if (c.to) {
        if (identity.guest) return ack?.({ error: "Log in to challenge a friend" });
        if (manager.activeGameOf(identity.id)) return ack?.({ error: "Finish your current game first" });
        target = await get<any>("SELECT id FROM users WHERE username=?", [c.to]).then((u) => (u ? { id: Number(u.id) } : undefined));
        if (!target) return ack?.({ error: "User not found" });
        if (!(await areFriends(identity.id, target.id))) return ack?.({ error: "You can only challenge friends directly" });
      }
      challenges.set(c.id, c);
      socket.join(`challenge:${c.id}`);
      if (target) notifyUser(target.id, "challenge:incoming", { id: c.id, from: c.from.username, rating: c.from.rating, tc: c.tc, rated: c.rated });
      ack?.({ ok: true, id: c.id });
    });

    socket.on("challenge:get", ({ id }: any, ack?: Function) => {
      const c = challenges.get(String(id));
      if (!c) return ack?.({ error: "This challenge has expired or was cancelled" });
      ack?.({ ok: true, challenge: { id: c.id, from: { username: c.from.username, rating: c.from.rating }, tc: c.tc, rated: c.rated, color: c.color } });
    });

    socket.on("challenge:cancel", ({ id }: any) => {
      const c = challenges.get(String(id));
      if (c && c.from.id === identity.id) { challenges.delete(c.id); io.to(`challenge:${c.id}`).emit("challenge:cancelled", { id: c.id }); }
    });

    socket.on("challenge:decline", ({ id }: any) => {
      const c = challenges.get(String(id));
      if (!c || c.to !== identity.username.toLowerCase()) return;
      challenges.delete(c.id);
      io.to(`challenge:${c.id}`).emit("challenge:declined", { id: c.id, by: identity.username });
    });

    socket.on("challenge:accept", async ({ id }: any, ack?: Function) => {
      const c = challenges.get(String(id));
      if (!c) return ack?.({ error: "This challenge has expired" });
      if (c.from.id === identity.id) return ack?.({ error: "You can't accept your own challenge" });
      if (manager.activeGameOf(identity.id) || manager.activeGameOf(c.from.id)) return ack?.({ error: "One of you is still in a game" });
      if (c.to && c.to !== identity.username.toLowerCase()) return ack?.({ error: "This challenge is for someone else" });
      if (c.rated && identity.guest) return ack?.({ error: "Log in to play rated games" });
      if (await isBlocked(c.from.id, identity.id)) return ack?.({ error: "You can't play this user" });
      challenges.delete(c.id);
      const me = await toPlayer(identity, c.tc);
      const from = await toPlayer(c.from, c.tc);
      const g = startGame(from, me, c.tc, c.rated, c.color === "random" ? undefined : c.color);
      io.to(`challenge:${c.id}`).emit("game:start", { id: g.id });
      ack?.({ ok: true, id: g.id });
    });

    socket.on("game:join", ({ id }: any, ack?: Function) => {
      const g = manager.games.get(String(id));
      if (!g) return ack?.({ error: "not-live" });
      socket.join(g.room);
      const color = g.colorOf(identity.id);
      if (!watching.has(g.id)) { watching.set(g.id, color); if (color) g.playerConnected(color, +1); }
      ack?.({ ok: true, state: g.state(), you: color });
    });

    socket.on("game:leave", ({ id }: any) => {
      const g = manager.games.get(String(id));
      if (!g || !watching.has(g.id)) return;
      const color = watching.get(g.id);
      watching.delete(g.id);
      socket.leave(g.room);
      if (color) g.playerConnected(color, -1);
    });

    socket.on("game:move", ({ id, uci }: any, ack?: Function) => {
      const g = manager.games.get(String(id));
      if (!g) return ack?.({ error: "Game not found" });
      const err = g.move(identity.id, String(uci || ""));
      if (err) { ack?.({ error: err, state: g.state() }); return; }
      ack?.({ ok: true });
    });

    const action = (name: string, fn: (g: ReturnType<typeof manager.games.get> & {}) => void) =>
      socket.on(name, ({ id }: any) => { const g = manager.games.get(String(id)); if (g) fn(g); });
    action("game:resign", (g) => g.resign(identity.id));
    action("game:abort", (g) => g.abort(identity.id));
    action("game:draw-offer", (g) => g.offerDraw(identity.id));
    action("game:draw-decline", (g) => g.declineDraw(identity.id));
    action("game:rematch", async (g) => {
      const c = g.colorOf(identity.id);
      if (!c || !g.end || g.rematchGameId) return;
      if (g.rematchOfferBy && g.rematchOfferBy !== c) {
        const ng = startGame(g.black, g.white, g.tc, g.rated, "w"); // swap colours
        g.rematchGameId = ng.id;
        g.rematchOfferBy = null;
        io.to(g.room).emit("game:start", { id: ng.id });
      } else g.rematchOfferBy = c;
      g.broadcast();
    });

    socket.on("game:chat", ({ id, index }: any) => {
      const g = manager.games.get(String(id));
      const msg = PRESET_MESSAGES[Number(index)];
      if (!g || !msg || !g.colorOf(identity.id)) return;
      io.to(g.room).emit("game:chat", { id: g.id, from: identity.username, text: msg, at: Date.now() });
    });

    socket.on("disconnect", () => {
      seeks.delete(socket.id);
      userSockets.get(identity.id)?.delete(socket.id);
      if (userSockets.get(identity.id)?.size === 0) userSockets.delete(identity.id);
      for (const [gid, color] of watching) {
        const g = manager.games.get(gid);
        if (g && color) g.playerConnected(color, -1);
      }
    });
  });

  return manager;
}
