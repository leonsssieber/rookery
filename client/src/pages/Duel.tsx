import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PuzzleBoard, usePuzzle } from "../components/PuzzleBoard";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Puzzle } from "../lib/puzzles";
import { emitAck, getSocket } from "../lib/socket";
import { sound } from "../lib/sound";

// Puzzle Duel: race someone (or the computer) through the same puzzles for 3 minutes.
// Every solved puzzle is a point; three mistakes and you're out. Unrated.
const ALONE_AFTER = 15; // seconds of waiting before we offer the computer
const BOT_RATING = 1400;

interface PlayerView { name: string; score: number; strikes: number; out: boolean }
type Phase =
  | { k: "lobby" }
  | { k: "waiting"; since: number }
  | { k: "invite"; id: string }
  | { k: "joining" }
  | { k: "play"; id: string | null; seat: 0 | 1; opponent: string; puzzles: Puzzle[]; startAt: number; endAt: number; strikes: number };

export default function Duel() {
  const { id: inviteId } = useParams();
  const nav = useNavigate();
  const { ensureIdentity } = useAuth();
  const [phase, setPhase] = useState<Phase>({ k: inviteId ? "joining" : "lobby" });
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [players, setPlayers] = useState<PlayerView[]>([]);
  const [result, setResult] = useState<{ winner: number | null } | null>(null);
  const [index, setIndex] = useState(0);
  const [stats, setStats] = useState<{ online: number; duelWaiting: number } | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);

  // Socket events for online duels
  useEffect(() => {
    let s: ReturnType<typeof getSocket> | null = null;
    let gone = false;
    const onStart = (d: any) => {
      const t = Date.now();
      setResult(null); setIndex(0);
      setPlayers([{ name: "", score: 0, strikes: 0, out: false }, { name: "", score: 0, strikes: 0, out: false }]);
      setPhase({ k: "play", id: d.id, seat: d.seat, opponent: d.opponent, puzzles: d.puzzles, startAt: t + d.startsIn, endAt: t + d.startsIn + d.duration, strikes: d.strikes });
      sound.start();
    };
    const onProgress = (v: any) => setPlayers(v.players);
    const onEnd = (v: any) => { setPlayers(v.players); setResult({ winner: v.winner }); sound.end(); };
    const onStats = (st: any) => setStats(st);
    ensureIdentity().then(() => {
      if (gone) return;
      s = getSocket();
      s.on("duel:start", onStart); s.on("duel:progress", onProgress); s.on("duel:end", onEnd); s.on("lobby:stats", onStats);
      if (inviteId) {
        emitAck("duel:accept", { id: inviteId }).then((r) => { if (r?.error) { setError(r.error); setPhase({ k: "lobby" }); } })
          .catch((e) => { setError(e.message); setPhase({ k: "lobby" }); });
      }
    }).catch(() => setError("Couldn't reach the game server. Check your connection and reload."));
    return () => {
      gone = true;
      s?.off("duel:start", onStart); s?.off("duel:progress", onProgress); s?.off("duel:end", onEnd); s?.off("lobby:stats", onStats);
      s?.emit("duel:cancel");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteId]);

  const findOpponent = async () => {
    setError("");
    try {
      const r = await emitAck("duel:queue", {});
      if (r?.error) return setError(r.error);
      setPhase({ k: "waiting", since: Date.now() });
    } catch (e: any) { setError(e.message); }
  };
  const invite = async () => {
    setError("");
    try {
      const r = await emitAck("duel:invite", {});
      if (r?.error) return setError(r.error);
      setPhase({ k: "invite", id: r.id });
    } catch (e: any) { setError(e.message); }
  };
  const cancel = () => { getSocket().emit("duel:cancel"); setPhase({ k: "lobby" }); if (inviteId) nav("/duel"); };
  const vsComputer = async () => {
    getSocket().emit("duel:cancel");
    setError("");
    try {
      const r = await api<{ puzzles: Puzzle[] }>("/duel/puzzles");
      const t = Date.now();
      setResult(null); setIndex(0);
      setPlayers([{ name: "", score: 0, strikes: 0, out: false }, { name: "", score: 0, strikes: 0, out: false }]);
      setPhase({ k: "play", id: null, seat: 0, opponent: `Computer (about ${BOT_RATING})`, puzzles: r.puzzles, startAt: t + 3000, endAt: t + 3000 + 180_000, strikes: 3 });
      sound.start();
    } catch (e: any) { setError(e.message); }
  };

  if (phase.k === "play") return <DuelGame phase={phase} now={now} players={players} setPlayers={setPlayers} result={result} setResult={setResult} index={index} setIndex={setIndex}
    again={() => { setPhase({ k: "lobby" }); setResult(null); if (inviteId) nav("/duel"); }} />;

  const waited = phase.k === "waiting" ? Math.floor((now - phase.since) / 1000) : 0;
  const link = phase.k === "invite" ? `${location.origin}${location.pathname.replace(/\/duel.*$/, "")}/duel/${phase.id}` : "";
  return (
    <div className="page duel-lobby">
      <h1>Puzzle Duel</h1>
      <p className="muted">Race another player through the same puzzles. They start easy and get harder. You have 3 minutes; every solved puzzle is a point, and three mistakes end your run. Duels are unrated.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {phase.k === "lobby" && (
        <div className="duel-options">
          <button className="btn btn-primary btn-lg" onClick={findOpponent}>Find an opponent</button>
          <button className="btn btn-lg" onClick={invite}>Invite a friend</button>
          <button className="btn btn-lg btn-ghost" onClick={vsComputer}>Race the computer</button>
          {stats && <p className="small muted">{stats.online} online{stats.duelWaiting ? ` · ${stats.duelWaiting} waiting for a duel` : ""}</p>}
        </div>
      )}
      {phase.k === "joining" && <p className="muted">Joining your friend's duel…</p>}
      {phase.k === "waiting" && (
        <div className="duel-options">
          <p>Looking for an opponent… <span className="muted">{waited}s</span></p>
          {waited >= ALONE_AFTER && (
            <div className="bot-offer">
              <p>Nobody else is looking for a duel right now.</p>
              <button className="btn btn-primary" onClick={vsComputer}>Race the computer instead</button>
            </div>
          )}
          <button className="btn btn-ghost" onClick={cancel}>Cancel</button>
        </div>
      )}
      {phase.k === "invite" && (
        <div className="duel-options">
          <p>Send this link to a friend. The duel starts as soon as they open it. Keep this page open.</p>
          <div className="row gap"><input className="duel-link" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
            <button className="btn" onClick={() => navigator.clipboard?.writeText(link)}>Copy</button></div>
          <button className="btn btn-ghost" onClick={cancel}>Cancel</button>
        </div>
      )}
      <p className="small muted"><Link to="/puzzles">Solo puzzle modes</Link> · <Link to="/lessons">Lessons</Link></p>
    </div>
  );
}

function DuelGame({ phase, now, players, setPlayers, result, setResult, index, setIndex, again }: {
  phase: Extract<Phase, { k: "play" }>; now: number; players: PlayerView[]; setPlayers: (p: PlayerView[] | ((p: PlayerView[]) => PlayerView[])) => void;
  result: { winner: number | null } | null; setResult: (r: { winner: number | null }) => void; index: number; setIndex: (n: number) => void; again: () => void;
}) {
  const online = phase.id !== null;
  const me = players[phase.seat] ?? { score: 0, strikes: 0, out: false, name: "" };
  const opp = players[1 - phase.seat] ?? { score: 0, strikes: 0, out: false, name: "" };
  const started = now >= phase.startAt;
  const left = Math.max(0, phase.endAt - now);
  const over = !!result || left === 0;
  const puzzle = !me.out && !over && started ? phase.puzzles[index] ?? null : null;
  const nextTimer = useRef<number | undefined>(undefined);
  const overRef = useRef(false);
  overRef.current = over;

  const answer = (solved: boolean) => {
    const i = index;
    if (online) getSocket().emit("duel:answer", { id: phase.id, index: i, solved });
    else setPlayers((ps) => ps.map((p, k) => k !== 0 ? p : { ...p, score: p.score + (solved ? 1 : 0), strikes: p.strikes + (solved ? 0 : 1), out: p.out || (!solved && p.strikes + 1 >= phase.strikes) || i + 1 >= phase.puzzles.length }));
    clearTimeout(nextTimer.current);
    nextTimer.current = window.setTimeout(() => setIndex(i + 1), solved ? 450 : 700);
  };
  const state = usePuzzle(puzzle, answer);
  useEffect(() => () => clearTimeout(nextTimer.current), []);

  // The computer opponent: takes longer and fails more often as the puzzles get harder.
  useEffect(() => {
    if (online || !started || over) return;
    let alive = true;
    let i = 0;
    const step = () => {
      if (!alive) return;
      const p = phase.puzzles[i];
      if (!p) return;
      const t = 2500 + Math.max(0, p.rating - 500) * 4 + Math.random() * 3000;
      setTimeout(() => {
        if (!alive || overRef.current || Date.now() > phase.endAt) return;
        const failP = 1 / (1 + Math.exp(-(p.rating - BOT_RATING) / 180));
        const solved = Math.random() > failP;
        let stop = false;
        setPlayers((ps) => ps.map((x, k) => {
          if (k !== 1 || x.out) return x;
          const strikes = x.strikes + (solved ? 0 : 1);
          stop = strikes >= phase.strikes;
          return { ...x, score: x.score + (solved ? 1 : 0), strikes, out: stop };
        }));
        i++;
        if (!stop) step();
      }, t);
    };
    step();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, online]);

  // End of a duel against the computer
  useEffect(() => {
    if (online || result) return;
    const done = left === 0 || (me.out && opp.out) || (me.out && opp.score > me.score) || (opp.out && me.score > opp.score);
    if (done && started) { setResult({ winner: me.score === opp.score ? null : me.score > opp.score ? 0 : 1 }); sound.end(); }
  }, [left === 0, me.out, opp.out, me.score, opp.score]);

  const mins = Math.floor(left / 60000), secs = Math.floor((left % 60000) / 1000);
  const countdown = Math.ceil((phase.startAt - now) / 1000);
  const strikesEl = (n: number) => <span className="duel-strikes" aria-label={`${n} of ${phase.strikes} mistakes`}>{Array.from({ length: phase.strikes }, (_, k) => <i key={k} className={k < n ? "x" : ""} />)}</span>;
  const iWon = result && result.winner === phase.seat;
  const iLost = result && result.winner !== null && result.winner !== phase.seat;
  const verdict = !result ? "Time!" : iWon ? "You won!" : iLost ? "You lost" : "Draw";

  return (
    <div className="game-layout duel-game">
      <div className="board-col">
        {puzzle ? <PuzzleBoard puzzle={puzzle} state={state} /> : (
          <div className="duel-wait">
            {!started ? <span className="duel-count">{countdown}</span>
              : over ? <span>{verdict}</span>
              : <span>You're out. Waiting for {phase.opponent}…</span>}
          </div>
        )}
      </div>
      <aside className="side-panel card duel-panel">
        <div className={`duel-clock ${left < 20_000 ? "low" : ""}`}>{mins}:{String(secs).padStart(2, "0")}</div>
        <div className="duel-score you">
          <span className="duel-name">You{me.out && !over ? <span className="muted"> · out</span> : null}</span><strong>{me.score}</strong>{strikesEl(me.strikes)}
        </div>
        <div className="duel-score">
          <span className="duel-name">{phase.opponent}{opp.out && !over ? <span className="muted"> · out</span> : null}</span><strong>{opp.score}</strong>{strikesEl(opp.strikes)}
        </div>
        {puzzle && <p className="small muted">Puzzle {index + 1} · rated about {puzzle.rating} · {state.solverColor === "w" ? "White" : "Black"} to move</p>}
        {over && (
          <div className="duel-result">
            <h2>{verdict}</h2>
            {result && <p className="small">{me.score} – {opp.score}{online ? "" : " against the computer"}</p>}
            <div className="row gap wrap"><button className="btn btn-primary" onClick={again}>Play again</button><Link className="btn" to="/puzzles">Solo puzzles</Link></div>
          </div>
        )}
      </aside>
    </div>
  );
}
