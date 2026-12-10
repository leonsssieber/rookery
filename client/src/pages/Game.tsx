import type { Api } from "chessground/api";
import { Chess } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Board } from "../components/Board";
import { Captured } from "../components/Captured";
import { GameOverCard } from "../components/GameOverCard";
import { MoveList, NavButtons } from "../components/MoveList";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dests, formatClock, isPromotion, replay, sideOf, tcLabel } from "../lib/chess";
import { playMoveSound, sound } from "../lib/sound";
import { loadOpenings, openingOf } from "../lib/openings";
import { emitAck, getSocket } from "../lib/socket";

const PRESETS = ["Hi!", "Good luck!", "Have fun!", "Thanks!", "Good game!", "Well played!", "Nice move!", "Oops", "Sorry", "Rematch?"];

interface GState {
  id: string; fen: string; moves: string[]; uci: string[]; turn: "w" | "b";
  white: any; black: any; tc: { initial: number; increment: number }; rated: boolean; category: string;
  clock: { w: number; b: number }; clocksRunning: boolean; serverTime: number;
  end: null | { result: string; termination: string; winner: "w" | "b" | null; ratingDiff?: { w: number; b: number } };
  drawOfferBy: "w" | "b" | null; rematchOfferBy: "w" | "b" | null; rematchGameId: string | null;
}

export default function Game() {
  const { id } = useParams();
  const { user, ensureIdentity } = useAuth();
  const nav = useNavigate();
  const [st, setSt] = useState<GState | null>(null);
  const [cardOpen, setCardOpen] = useState(false); // game-over card, only for games that end while watched
  const [you, setYou] = useState<"w" | "b" | null>(null);
  const [error, setError] = useState("");
  const [ply, setPly] = useState<number | null>(null); // null = follow live position
  const [now, setNow] = useState(Date.now());
  const [chat, setChat] = useState<{ from: string; text: string }[]>([]);
  const [presence, setPresence] = useState({ w: true, b: true });
  const [flipped, setFlipped] = useState(false);
  const recvAt = useRef(Date.now());
  const cg = useRef<Api | null>(null);
  const lastLen = useRef(0);
  const lowTimeWarned = useRef(false);

  // Join the game room
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureIdentity();
      const s = getSocket();
      const join = async () => {
        const r = await emitAck("game:join", { id }).catch((e) => ({ error: e.message }));
        if (cancelled) return;
        if (r.error === "not-live") {
          // Finished games live in the archive: open them in the analysis board.
          const g = await api(`/games/${id}`).catch(() => null);
          if (g && !g.live) nav(`/analysis?game=${id}`, { replace: true });
          else setError("Game not found");
          return;
        }
        if (r.error) return setError(r.error);
        recvAt.current = Date.now();
        lastLen.current = r.state.moves.length;
        setSt(r.state); setYou(r.you);
      };
      const onState = (gs: GState) => {
        if (gs.id !== id) return;
        recvAt.current = Date.now();
        setSt((prev) => {
          if (gs.moves.length > lastLen.current) playMoveSound(gs.moves[gs.moves.length - 1]);
          if (gs.end && !prev?.end) { sound.end(); if (prev) setCardOpen(true); }
          lastLen.current = gs.moves.length;
          return gs;
        });
      };
      const onChat = (m: any) => m.id === id && setChat((c) => [...c.slice(-30), m]);
      const onPresence = (p: any) => p.id === id && setPresence(p.connected);
      s.on("game:state", onState);
      s.on("game:chat", onChat);
      s.on("game:presence", onPresence);
      s.on("connect", join); // re-join after reconnects
      if (s.connected) join();
      sound.start();
      return () => { s.off("game:state", onState); s.off("game:chat", onChat); s.off("game:presence", onPresence); s.off("connect", join); };
    })().then((cleanup) => { if (cancelled) cleanup?.(); else cleanupRef.current = cleanup; });
    setCardOpen(false);
    return () => { cancelled = true; cleanupRef.current?.(); getSocket().emit("game:leave", { id }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const cleanupRef = useRef<(() => void) | undefined>(undefined);

  // Local clock tick
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);

  // Play a queued premove when it becomes our turn
  useEffect(() => {
    if (st && you && st.turn === you && !st.end) cg.current?.playPremove();
  }, [st?.moves.length]);

  const chess = useMemo(() => (st ? replay(st.uci).chess : new Chess()), [st?.uci.join(",")]);
  const legalDests = useMemo(() => dests(chess), [chess]);
  const viewPly = ply ?? (st?.moves.length || 0);
  const [openings, setOpenings] = useState<Record<string, [string, string]> | null>(null);
  useEffect(() => { void loadOpenings().then(setOpenings); }, []);
  const opening = useMemo(() => (openings && st ? openingOf(openings, st.uci.slice(0, Math.min(viewPly, 40))) : null), [openings, st?.uci.length, viewPly]);
  const viewChess = useMemo(() => (st ? replay(st.uci.slice(0, viewPly)).chess : new Chess()), [st?.uci.join(","), viewPly]);
  const live = viewPly === (st?.moves.length || 0);

  const clocks = useMemo(() => {
    if (!st) return { w: 0, b: 0 };
    const c = { ...st.clock };
    if (st.clocksRunning && !st.end) c[st.turn] = Math.max(0, c[st.turn] - (now - recvAt.current));
    return c;
  }, [st, now]);

  useEffect(() => {
    if (!st || !you || st.end || !st.clocksRunning) return;
    if (clocks[you] < 10_000 && st.tc.initial >= 60 && !lowTimeWarned.current) { lowTimeWarned.current = true; sound.lowTime(); }
  }, [clocks, you, st]);

  const onMove = useCallback(async (uci: string) => {
    if (!st) return;
    const r = await emitAck("game:move", { id: st.id, uci }).catch((e) => ({ error: e.message }));
    if (r.error) { setError(r.error); if (r.state) setSt(r.state); setTimeout(() => setError(""), 2500); }
  }, [st?.id]);

  if (error && !st) return <div className="page"><p className="error">{error}</p><Link to="/play">Back to the lobby</Link></div>;
  if (!st) return <div className="page"><p className="muted">Loading game…</p></div>;

  const orientation = sideOf(you === "b" ? (flipped ? "w" : "b") : flipped ? "b" : "w");
  const top = orientation === "white" ? "b" : "w";
  const bottom = top === "w" ? "b" : "w";
  const player = (c: "w" | "b") => (c === "w" ? st.white : st.black);
  const canMove = !!you && !st.end && live;
  const last = viewPly > 0 ? st.uci[viewPly - 1] : undefined;
  const resultText = st.end ? endText(st.end, st) : "";

  const PlayerBar = ({ c }: { c: "w" | "b" }) => {
    const p = player(c);
    const running = st.clocksRunning && !st.end && st.turn === c;
    const diff = st.end?.ratingDiff?.[c];
    return (
      <div className={`player-bar ${running ? "running" : ""}`}>
        <div className="pname">
          <span className={`avatar side-${c}`}>{p.username[0]?.toUpperCase()}<span className={`dot ${presence[c] ? "on" : "off"}`} title={presence[c] ? "Connected" : "Disconnected"} /></span>
          {p.guest || !p.id ? <span>{p.username}</span> : <Link to={`/@/${p.username}`}>{p.username}</Link>}
          <span className="muted">{p.rating}{p.provisional ? "?" : ""}</span>
          {diff !== undefined && <span className={diff >= 0 ? "pos" : "neg"}>{diff >= 0 ? `+${diff}` : diff}</span>}
          <Captured fen={viewChess.fen()} side={c} />
        </div>
        <div className={`clock ${clocks[c] < 20_000 ? "low" : ""}`}>{formatClock(clocks[c])}</div>
      </div>
    );
  };

  return (
    <div className="game-layout">
      <div className="board-col">
        <PlayerBar c={top} />
        <Board
          fen={viewChess.fen()}
          orientation={orientation}
          turnColor={sideOf(viewChess.turn())}
          movableColor={canMove ? sideOf(you!) : undefined}
          dests={canMove ? legalDests : undefined}
          premove={canMove}
          lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined}
          check={viewChess.inCheck()}
          onMove={onMove}
          isPromotion={(f, t) => isPromotion(chess, f, t)}
          apiRef={(a) => (cg.current = a)}
          end={st.end && viewPly === st.moves.length ? st.end : null}
        />
        <PlayerBar c={bottom} />
        {cardOpen && st.end && st.end.termination !== "aborted" && (
          <GameOverCard
            title={!st.end.winner ? "Draw" : you ? (st.end.winner === you ? "You won!" : "You lost") : `${(st.end.winner === "w" ? st.white : st.black).username} won`}
            subtitle={endHow(st.end)}
            tone={!st.end.winner ? "draw" : !you ? "neutral" : st.end.winner === you ? "win" : "loss"}
            winner={st.end.winner}
            players={(["w", "b"] as const).map((c) => { const pl = c === "w" ? st.white : st.black; return { name: pl.username, side: c, rating: pl.rating, diff: st.end?.ratingDiff?.[c] }; }) as any}
            reviewTo={`/analysis?game=${st.id}&review=1`}
            actions={you ? [
              st.rematchGameId ? { label: "Go to rematch", onClick: () => nav(`/game/${st.rematchGameId}`) }
                : { label: st.rematchOfferBy && st.rematchOfferBy !== you ? "Accept rematch" : st.rematchOfferBy === you ? "Rematch offered" : "Rematch", disabled: st.rematchOfferBy === you, onClick: () => getSocket().emit("game:rematch", { id: st.id }) },
              { label: `New ${tcLabel(st.tc)}`, to: `/play?seek=${st.tc.initial}%2B${st.tc.increment}` },
            ] : []}
            onClose={() => setCardOpen(false)}
          />
        )}
      </div>

      <aside className="side-panel card">
        <div className="row between">
          <strong>{st.rated ? "Rated" : "Casual"} · {tcLabel(st.tc)}</strong>
          <button className="btn btn-sm btn-ghost" onClick={() => setFlipped((f) => !f)} aria-label="Flip board"><Icon name="flip" size={18} /></button>
        </div>
        {!st.clocksRunning && !st.end && <p className="muted small">{st.moves.length === 0 ? "White" : "Black"} has 30 seconds for the first move, or the game is aborted.</p>}
        {st.end && (
          <div className="result">
            <strong>{st.end.result}</strong> <span>{resultText}</span>
          </div>
        )}
        {error && <p className="error small">{error}</p>}
        {opening && <p className="small opening-name"><span className="muted">{opening.eco}</span> {opening.name}</p>}
        <MoveList san={st.moves} current={viewPly} onSelect={(n) => setPly(n === st.moves.length ? null : n)} />
        <NavButtons ply={viewPly} max={st.moves.length} setPly={(n) => setPly(n === st.moves.length ? null : n)} />

        {you && !st.end && (
          <div className="actions">
            {st.moves.length < 2 ? (
              <button className="btn" onClick={() => getSocket().emit("game:abort", { id: st.id })}>Abort</button>
            ) : (
              <>
                {st.drawOfferBy && st.drawOfferBy !== you ? (
                  <>
                    <span className="small">Draw offered</span>
                    <button className="btn btn-primary btn-sm" onClick={() => getSocket().emit("game:draw-offer", { id: st.id })}>Accept</button>
                    <button className="btn btn-sm" onClick={() => getSocket().emit("game:draw-decline", { id: st.id })}>Decline</button>
                  </>
                ) : (
                  <button className="btn" disabled={st.drawOfferBy === you} onClick={() => getSocket().emit("game:draw-offer", { id: st.id })}><Icon name="handshake" size={18} />{st.drawOfferBy === you ? "Draw offered" : "Offer draw"}</button>
                )}
                <button className="btn" onClick={() => confirm("Resign this game?") && getSocket().emit("game:resign", { id: st.id })}><Icon name="flag" size={18} />Resign</button>
              </>
            )}
          </div>
        )}
        {you && st.end && (
          <div className="actions">
            {st.rematchGameId ? (
              <button className="btn btn-primary" onClick={() => nav(`/game/${st.rematchGameId}`)}>Go to rematch</button>
            ) : (
              <button className="btn btn-primary" disabled={st.rematchOfferBy === you} onClick={() => getSocket().emit("game:rematch", { id: st.id })}>
                {st.rematchOfferBy && st.rematchOfferBy !== you ? "Accept rematch" : st.rematchOfferBy === you ? "Rematch offered" : "Rematch"}
              </button>
            )}
            <Link className="btn" to="/play">New opponent</Link>
            {st.end.termination !== "aborted" && <Link className="btn" to={`/analysis?game=${st.id}`}>Analyse</Link>}
          </div>
        )}

        {you && (
          <div className="chat">
            <div className="chat-log" aria-live="polite">
              {chat.map((m, i) => <div key={i}><strong>{m.from}:</strong> {m.text}</div>)}
            </div>
            <div className="chat-presets">
              {PRESETS.map((p, i) => <button key={p} className="chip" onClick={() => getSocket().emit("game:chat", { id: st.id, index: i })}>{p}</button>)}
            </div>
          </div>
        )}
        {!user?.guest && you && <ReportLink username={you === "w" ? st.black.username : st.white.username} guest={(you === "w" ? st.black : st.white).guest} />}
      </aside>
    </div>
  );
}

function ReportLink({ username, guest }: { username: string; guest: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState("");
  if (done) return <p className="small muted">{done}</p>;
  if (!open) return <button className="linklike small" onClick={() => setOpen(true)}>Report or block {username}</button>;
  return (
    <div className="stack small">
      <textarea placeholder="What happened?" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
      <div className="row gap">
        <button className="btn btn-sm" onClick={() => api("/report", { body: { username, reason } }).then(() => setDone("Thanks, we received your report.")).catch((e) => setDone(e.message))} disabled={!reason}>Send report</button>
        {!guest && <button className="btn btn-sm" onClick={() => api("/block", { body: { username } }).then(() => setDone(`${username} is blocked. You won't be paired again.`)).catch((e) => setDone(e.message))}>Block</button>}
      </div>
    </div>
  );
}

/** "by checkmate", "on time", "by stalemate"… */
export function endHow(end: NonNullable<GState["end"]>) {
  const how: Record<string, string> = { checkmate: "by checkmate", resignation: "by resignation", timeout: "on time", abandonment: "opponent left", agreement: "by agreement", repetition: "by repetition", stalemate: "by stalemate" };
  return how[end.termination] || `by ${end.termination}`;
}

export function endText(end: NonNullable<GState["end"]>, st: { white: any; black: any }) {
  const winner = end.winner === "w" ? st.white.username : end.winner === "b" ? st.black.username : null;
  const t = end.termination;
  if (t === "aborted") return "Game aborted";
  if (!winner) return `Draw by ${t}`;
  const how: Record<string, string> = { checkmate: "by checkmate", resignation: "by resignation", timeout: "on time", abandonment: "– opponent left" };
  return `${winner} won ${how[t] || `by ${t}`}`;
}
