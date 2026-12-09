// Live games. The server is authoritative: it validates every move,
// runs both clocks and decides the result and rating changes.
import { Chess } from "chess.js";
import { randomBytes } from "node:crypto";
import type { Server } from "socket.io";
import type { Identity } from "./auth.js";
import { run } from "./db.js";
import { updateRating } from "./glicko.js";
import { categoryFor, getRating, saveRating, type Category } from "./users.js";

export type Color = "w" | "b";
export interface TimeControl { initial: number; increment: number } // seconds

export interface Player extends Identity { rating: number; provisional: boolean }

export interface GameEnd { result: "1-0" | "0-1" | "1/2-1/2"; termination: string; winner: Color | null; ratingDiff?: { w: number; b: number } }

const ABORT_FIRST_MOVE_MS = 30_000;
const DISCONNECT_FORFEIT_MS = 60_000;
export const PRESET_MESSAGES = ["Hi!", "Good luck!", "Have fun!", "Thanks!", "Good game!", "Well played!", "Nice move!", "Oops", "Sorry", "Rematch?"];

export class LiveGame {
  id = randomBytes(6).toString("base64url");
  chess = new Chess();
  clock: Record<Color, number>;
  turnStartedAt = Date.now();
  moves: { san: string; uci: string; clock: number }[] = [];
  createdAt = Date.now();
  end: GameEnd | null = null;
  drawOfferBy: Color | null = null;
  rematchOfferBy: Color | null = null;
  rematchGameId: string | null = null;
  category: Exclude<Category, "puzzle">;
  private flagTimer: NodeJS.Timeout | null = null;
  private abortTimer: NodeJS.Timeout | null = null;
  disconnectTimers: Partial<Record<Color, NodeJS.Timeout>> = {};
  connected: Record<Color, number> = { w: 0, b: 0 };

  constructor(
    public manager: GameManager,
    public white: Player,
    public black: Player,
    public tc: TimeControl,
    public rated: boolean,
  ) {
    this.clock = { w: tc.initial * 1000, b: tc.initial * 1000 };
    this.category = categoryFor(tc.initial, tc.increment);
    this.abortTimer = setTimeout(() => this.finish({ result: "1/2-1/2", termination: "aborted", winner: null }), ABORT_FIRST_MOVE_MS);
  }

  get turn(): Color { return this.chess.turn(); }
  get room() { return `game:${this.id}`; }
  colorOf(userId: number): Color | null {
    if (this.white.id === userId) return "w";
    if (this.black.id === userId) return "b";
    return null;
  }
  /** Clocks only run once both players made their first move (like most sites). */
  get clocksRunning() { return this.moves.length >= 2 && !this.end; }

  liveClock(): Record<Color, number> {
    const c = { ...this.clock };
    if (this.clocksRunning) c[this.turn] = Math.max(0, c[this.turn] - (Date.now() - this.turnStartedAt));
    return c;
  }

  state() {
    return {
      id: this.id,
      white: pub(this.white),
      black: pub(this.black),
      tc: this.tc,
      rated: this.rated,
      category: this.category,
      fen: this.chess.fen(),
      moves: this.moves.map((m) => m.san),
      uci: this.moves.map((m) => m.uci),
      clock: this.liveClock(),
      clocksRunning: this.clocksRunning,
      turn: this.turn,
      end: this.end,
      drawOfferBy: this.drawOfferBy,
      rematchOfferBy: this.rematchOfferBy,
      rematchGameId: this.rematchGameId,
      serverTime: Date.now(),
    };
  }

  move(userId: number, uci: string): string | null {
    if (this.end) return "Game is over";
    const color = this.colorOf(userId);
    if (!color) return "You are not playing this game";
    if (color !== this.turn) return "Not your turn";
    const now = Date.now();
    if (this.clocksRunning) {
      const left = this.clock[color] - (now - this.turnStartedAt);
      if (left <= 0) { this.flag(color); return "Time is up"; }
      this.clock[color] = left + this.tc.increment * 1000;
    }
    let m;
    try {
      m = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    } catch {
      return "Illegal move";
    }
    this.moves.push({ san: m.san, uci: m.from + m.to + (m.promotion || ""), clock: this.clock[color] });
    this.turnStartedAt = now;
    if (this.drawOfferBy && this.drawOfferBy !== color) this.drawOfferBy = null; // moving declines a draw offer
    if (this.moves.length === 1) {
      // White moved: give black a fresh 30s to make the first move.
      if (this.abortTimer) clearTimeout(this.abortTimer);
      this.abortTimer = setTimeout(() => this.finish({ result: "1/2-1/2", termination: "aborted", winner: null }), ABORT_FIRST_MOVE_MS);
    } else if (this.moves.length === 2 && this.abortTimer) {
      clearTimeout(this.abortTimer);
      this.abortTimer = null;
    }

    if (this.chess.isCheckmate()) this.finish({ result: color === "w" ? "1-0" : "0-1", termination: "checkmate", winner: color });
    else if (this.chess.isStalemate()) this.finish({ result: "1/2-1/2", termination: "stalemate", winner: null });
    else if (this.chess.isInsufficientMaterial()) this.finish({ result: "1/2-1/2", termination: "insufficient material", winner: null });
    else if (this.chess.isThreefoldRepetition()) this.finish({ result: "1/2-1/2", termination: "threefold repetition", winner: null });
    else if (this.chess.isDrawByFiftyMoves()) this.finish({ result: "1/2-1/2", termination: "50-move rule", winner: null });
    else this.scheduleFlag();
    this.broadcast();
    return null;
  }

  private scheduleFlag() {
    if (this.flagTimer) clearTimeout(this.flagTimer);
    if (!this.clocksRunning) return;
    const color = this.turn;
    this.flagTimer = setTimeout(() => this.flag(color), this.clock[color] + 50);
  }

  private flag(color: Color) {
    if (this.end) return;
    this.clock[color] = 0;
    const other: Color = color === "w" ? "b" : "w";
    // If the side that still has time cannot possibly mate, it's a draw.
    if (insufficientToMate(this.chess, other)) this.finish({ result: "1/2-1/2", termination: "timeout vs insufficient material", winner: null });
    else this.finish({ result: other === "w" ? "1-0" : "0-1", termination: "timeout", winner: other });
    this.broadcast();
  }

  resign(userId: number) {
    const c = this.colorOf(userId);
    if (!c || this.end) return;
    if (this.moves.length < 2) this.finish({ result: "1/2-1/2", termination: "aborted", winner: null });
    else this.finish({ result: c === "w" ? "0-1" : "1-0", termination: "resignation", winner: c === "w" ? "b" : "w" });
    this.broadcast();
  }

  abort(userId: number) {
    if (!this.colorOf(userId) || this.end || this.moves.length >= 2) return;
    this.finish({ result: "1/2-1/2", termination: "aborted", winner: null });
    this.broadcast();
  }

  offerDraw(userId: number) {
    const c = this.colorOf(userId);
    if (!c || this.end || this.moves.length < 2) return;
    if (this.drawOfferBy && this.drawOfferBy !== c) {
      this.finish({ result: "1/2-1/2", termination: "agreement", winner: null });
    } else this.drawOfferBy = c;
    this.broadcast();
  }

  declineDraw(userId: number) {
    const c = this.colorOf(userId);
    if (c && this.drawOfferBy && this.drawOfferBy !== c) { this.drawOfferBy = null; this.broadcast(); }
  }

  claimAbandonment(color: Color) {
    if (this.end) return;
    const other: Color = color === "w" ? "b" : "w";
    if (this.moves.length < 2) this.finish({ result: "1/2-1/2", termination: "aborted", winner: null });
    else this.finish({ result: other === "w" ? "1-0" : "0-1", termination: "abandonment", winner: other });
    this.broadcast();
  }

  playerConnected(color: Color, delta: number) {
    this.connected[color] = Math.max(0, this.connected[color] + delta);
    const t = this.disconnectTimers[color];
    if (this.connected[color] > 0 && t) { clearTimeout(t); delete this.disconnectTimers[color]; }
    if (this.connected[color] === 0 && !this.end && !t) {
      this.disconnectTimers[color] = setTimeout(() => this.claimAbandonment(color), DISCONNECT_FORFEIT_MS);
    }
    this.manager.io.to(this.room).emit("game:presence", { id: this.id, connected: { w: this.connected.w > 0, b: this.connected.b > 0 } });
  }

  async finish(end: GameEnd) {
    if (this.end) return;
    this.end = end;
    // Freeze the clock of the side to move
    if (this.clocksRunning === false && this.moves.length >= 2) {
      /* already stopped */
    }
    if (this.moves.length >= 2) this.clock[this.turn] = Math.max(0, this.clock[this.turn] - (Date.now() - this.turnStartedAt));
    for (const t of [this.flagTimer, this.abortTimer, ...Object.values(this.disconnectTimers)]) if (t) clearTimeout(t);
    this.drawOfferBy = null;

    if (end.termination !== "aborted") {
      if (this.rated && !this.white.guest && !this.black.guest) {
        try {
          const [rw, rb] = await Promise.all([getRating(this.white.id, this.category), getRating(this.black.id, this.category)]);
          const sw = end.result === "1-0" ? 1 : end.result === "0-1" ? 0 : 0.5;
          const nw = updateRating(rw, rb, sw);
          const nb = updateRating(rb, rw, 1 - sw);
          await saveRating(this.white.id, this.category, nw);
          await saveRating(this.black.id, this.category, nb);
          end.ratingDiff = { w: Math.round(nw.rating) - Math.round(rw.rating), b: Math.round(nb.rating) - Math.round(rb.rating) };
        } catch (e) {
          console.error("rating update failed", e);
        }
      }
      await this.persist().catch((e) => console.error("persist failed", e));
    }
    this.broadcast();
    this.manager.onGameEnd(this);
  }

  pgn() {
    const date = new Date(this.createdAt);
    const d = `${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, "0")}.${String(date.getUTCDate()).padStart(2, "0")}`;
    const headers: [string, string][] = [
      ["Event", `${this.rated ? "Rated" : "Casual"} ${this.category} game`],
      ["Site", this.manager.siteName],
      ["Date", d],
      ["White", this.white.username],
      ["Black", this.black.username],
      ["Result", this.end?.result || "*"],
      ["WhiteElo", String(this.white.rating)],
      ["BlackElo", String(this.black.rating)],
      ["TimeControl", `${this.tc.initial}+${this.tc.increment}`],
      ["Termination", this.end?.termination || ""],
    ];
    let body = "";
    this.moves.forEach((m, i) => {
      if (i % 2 === 0) body += `${i / 2 + 1}. `;
      body += m.san + " ";
    });
    return headers.map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`).join("\n") + "\n\n" + body + (this.end?.result || "*");
  }

  private async persist() {
    await run(
      `INSERT INTO games (id, source, white_id, black_id, white_name, black_name, white_rating, black_rating, white_diff, black_diff,
        time_control, category, rated, result, termination, pgn, started_at, ended_at)
       VALUES (?, 'live', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        this.id,
        this.white.guest ? null : this.white.id,
        this.black.guest ? null : this.black.id,
        this.white.username,
        this.black.username,
        this.white.rating,
        this.black.rating,
        this.end?.ratingDiff?.w ?? null,
        this.end?.ratingDiff?.b ?? null,
        `${this.tc.initial}+${this.tc.increment}`,
        this.category,
        this.rated ? 1 : 0,
        this.end!.result,
        this.end!.termination,
        this.pgn(),
        this.createdAt,
        Date.now(),
      ],
    );
  }

  broadcast() {
    this.manager.io.to(this.room).emit("game:state", this.state());
  }
}

function pub(p: Player) {
  return { id: p.guest ? null : p.id, username: p.username, rating: p.rating, provisional: p.provisional, guest: p.guest };
}

/** Can `color` still deliver checkmate with the material it has? (lenient, FIDE-like) */
function insufficientToMate(chess: Chess, color: Color) {
  const pieces = chess.board().flat().filter((p) => p && p.color === color).map((p) => p!.type);
  const nonKing = pieces.filter((t) => t !== "k");
  if (nonKing.length === 0) return true;
  if (nonKing.length === 1 && (nonKing[0] === "n" || nonKing[0] === "b")) return true;
  return false;
}

export class GameManager {
  games = new Map<string, LiveGame>();
  constructor(public io: Server, public siteName: string) {}

  create(a: Player, b: Player, tc: TimeControl, rated: boolean, colorA?: Color) {
    const aWhite = colorA ? colorA === "w" : Math.random() < 0.5;
    const g = new LiveGame(this, aWhite ? a : b, aWhite ? b : a, tc, rated);
    this.games.set(g.id, g);
    return g;
  }

  activeGameOf(userId: number) {
    for (const g of this.games.values()) if (!g.end && g.colorOf(userId)) return g;
    return null;
  }

  onGameEnd(g: LiveGame) {
    // Keep finished games in memory for a while so players can see the result / rematch.
    setTimeout(() => this.games.delete(g.id), 10 * 60_000);
  }
}
