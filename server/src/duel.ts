// Puzzle Duel: two players race through the same puzzles for 3 minutes. The server picks
// the puzzles, owns the clock and keeps the score; three mistakes and you're out. Unrated.
import { randomBytes } from "node:crypto";
import type { Server, Socket } from "socket.io";
import type { Identity } from "./auth.js";
import { duelPuzzles } from "./puzzles.js";

const DURATION = 180_000;
const COUNTDOWN = 3_000;
const STRIKES = 3;
const MIN_ANSWER_MS = 700; // faster than any human can see the board and move

interface Side { id: number; name: string; socketId: string; index: number; score: number; strikes: number; lastAt: number; out: boolean }
interface Duel { id: string; a: Side; b: Side; puzzles: ReturnType<typeof duelPuzzles>; startsAt: number; endsAt: number; timer?: NodeJS.Timeout; over: boolean }
interface Waiting { socketId: string; id: number; name: string; since: number }

export function setupDuels(io: Server, isBlocked: (a: number, b: number) => Promise<boolean>) {
  const queue = new Map<string, Waiting>(); // socket id -> waiting player
  const invites = new Map<string, Waiting & { createdAt: number }>(); // invite id -> host
  const duels = new Map<string, Duel>();
  const bySocket = new Map<string, string>(); // socket id -> duel id

  const view = (d: Duel) => ({
    id: d.id,
    players: [d.a, d.b].map((s) => ({ name: s.name, score: s.score, strikes: s.strikes, out: s.out })),
  });

  function start(x: Waiting, y: Waiting) {
    const now = Date.now();
    const side = (w: Waiting): Side => ({ id: w.id, name: w.name, socketId: w.socketId, index: 0, score: 0, strikes: 0, lastAt: now + COUNTDOWN, out: false });
    const d: Duel = { id: randomBytes(6).toString("base64url"), a: side(x), b: side(y), puzzles: duelPuzzles(), startsAt: now + COUNTDOWN, endsAt: now + COUNTDOWN + DURATION, over: false };
    duels.set(d.id, d);
    for (const [me, opp, seat] of [[d.a, d.b, 0], [d.b, d.a, 1]] as const) {
      bySocket.set(me.socketId, d.id);
      io.to(me.socketId).emit("duel:start", { id: d.id, seat, opponent: opp.name, puzzles: d.puzzles, startsIn: COUNTDOWN, duration: DURATION, strikes: STRIKES });
    }
    d.timer = setTimeout(() => finish(d), COUNTDOWN + DURATION + 500);
  }

  function finish(d: Duel) {
    if (d.over) return;
    d.over = true;
    clearTimeout(d.timer);
    const winner = d.a.score === d.b.score ? null : d.a.score > d.b.score ? 0 : 1;
    for (const s of [d.a, d.b]) { io.to(s.socketId).emit("duel:end", { ...view(d), winner }); bySocket.delete(s.socketId); }
    setTimeout(() => duels.delete(d.id), 60_000);
  }

  /** A player left (closed the page or went elsewhere in the app): they're out of the running duel. */
  function leave(socketId: string) {
    queue.delete(socketId);
    for (const [id, inv] of invites) if (inv.socketId === socketId) invites.delete(id);
    const d = duels.get(bySocket.get(socketId) || "");
    bySocket.delete(socketId);
    if (!d || d.over) return;
    const s = d.a.socketId === socketId ? d.a : d.b;
    s.out = true;
    io.to(d.a.socketId).to(d.b.socketId).emit("duel:progress", view(d));
    const other = s === d.a ? d.b : d.a;
    if (other.out || other.score > s.score) finish(d);
  }

  // Pair waiting players, oldest first.
  setInterval(async () => {
    const list = [...queue.values()].sort((p, q) => p.since - q.since);
    const used = new Set<string>();
    for (const p of list) {
      if (used.has(p.socketId)) continue;
      for (const q of list) {
        if (q === p || used.has(q.socketId) || q.id === p.id) continue;
        if (await isBlocked(p.id, q.id)) continue;
        used.add(p.socketId); used.add(q.socketId);
        queue.delete(p.socketId); queue.delete(q.socketId);
        start(p, q);
        break;
      }
    }
    const cutoff = Date.now() - 30 * 60_000;
    for (const [id, inv] of invites) if (inv.createdAt < cutoff) invites.delete(id);
  }, 1000);

  return {
    /** Number of people waiting for a duel (shown in the lobby). */
    waiting: () => queue.size,
    register(socket: Socket, identity: Identity) {
      const me = (): Waiting => ({ socketId: socket.id, id: identity.id, name: identity.username, since: Date.now() });
      const busy = () => bySocket.has(socket.id);

      socket.on("duel:queue", (_: unknown, ack?: Function) => {
        if (busy()) return ack?.({ error: "You're already in a duel" });
        queue.set(socket.id, me());
        ack?.({ ok: true, waiting: queue.size });
      });
      socket.on("duel:cancel", () => leave(socket.id));
      socket.on("duel:invite", (_: unknown, ack?: Function) => {
        if (busy()) return ack?.({ error: "You're already in a duel" });
        const id = randomBytes(5).toString("base64url");
        invites.set(id, { ...me(), createdAt: Date.now() });
        ack?.({ id });
      });
      socket.on("duel:accept", async ({ id }: any, ack?: Function) => {
        const inv = invites.get(String(id));
        if (!inv) return ack?.({ error: "This invite has expired or was already used" });
        if (inv.id === identity.id) return ack?.({ error: "That's your own invite: send the link to a friend" });
        if (busy()) return ack?.({ error: "You're already in a duel" });
        if (await isBlocked(inv.id, identity.id)) return ack?.({ error: "You can't play this player" });
        if (!io.sockets.sockets.has(inv.socketId)) { invites.delete(String(id)); return ack?.({ error: "Your friend isn't on the page any more" }); }
        invites.delete(String(id));
        queue.delete(inv.socketId); queue.delete(socket.id);
        ack?.({ ok: true });
        start(inv, me());
      });
      socket.on("duel:answer", ({ id, index, solved }: any, ack?: Function) => {
        const d = duels.get(String(id));
        if (!d || d.over) return ack?.({ error: "This duel is over" });
        const s = d.a.socketId === socket.id ? d.a : d.b.socketId === socket.id ? d.b : null;
        if (!s || s.out) return ack?.({ error: "Not playing" });
        const now = Date.now();
        // Answers must come in order, once each, inside the time, and not impossibly fast.
        if (index !== s.index || now < d.startsAt || now > d.endsAt + 1500 || (solved && now - s.lastAt < MIN_ANSWER_MS)) return ack?.({ error: "Answer not counted" });
        s.index++;
        s.lastAt = now;
        if (solved) s.score++; else s.strikes++;
        if (s.strikes >= STRIKES || s.index >= d.puzzles.length) s.out = true;
        io.to(d.a.socketId).to(d.b.socketId).emit("duel:progress", view(d));
        ack?.({ ok: true });
        // Both out, or one is out and already behind: the result can't change.
        const other = s === d.a ? d.b : d.a;
        if ((d.a.out && d.b.out) || (s.out && other.score > s.score) || (other.out && s.score > other.score)) finish(d);
      });
      socket.on("disconnect", () => leave(socket.id));
    },
  };
}
