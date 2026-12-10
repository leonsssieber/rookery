import { Chess } from "chess.js";
import type { Api } from "chessground/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Board } from "../components/Board";
import { Captured } from "../components/Captured";
import { GameOverCard } from "../components/GameOverCard";
import { MoveList } from "../components/MoveList";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { buildPgn, dests, formatClock, isPromotion, sideOf, tcLabel } from "../lib/chess";
import { pickMove } from "../lib/botmove";
import { BOT_LEVELS, Engine, type BotLevel } from "../lib/engine";
import { playMoveSound, sound } from "../lib/sound";
import { QUICK_TCS } from "./PlayOnline";

const SAVE_KEY = "rookery.computerGame";
type Side = "w" | "b";
type Tc = { initial: number; increment: number };
interface BotGame {
  you: Side;
  level: BotLevel;
  uci: string[];
  tc?: Tc;                       // no tc = untimed
  clock?: { w: number; b: number }; // ms left, as of turnStart
  turnStart?: number;
  flag?: Side;                   // side that ran out of time
  fallback?: boolean;            // started because nobody was seeking online
}

const randn = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/**
 * How long the bot "thinks", in ms. People play book moves and recaptures fast, think longer in
 * the middlegame, sometimes sink into a long think, and play faster when their clock is low.
 */
/** inc is the increment in seconds. */
function thinkTime(c: Chess, lvl: BotLevel, clockLeft: number | null, inc: number) {
  const legal = c.moves({ verbose: true });
  if (legal.length === 1) return 250 + Math.random() * 300;
  const hist = c.history({ verbose: true });
  const ply = hist.length;
  const last = hist[ply - 1];
  const recapture = !!last?.captured && legal.some((m) => m.to === last.to && m.captured);
  let base = ply < 10 ? 650 : ply < 70 ? 2100 : 1400;
  if (recapture) base = 750;
  if (c.inCheck()) base *= 1.25;
  base *= lvl.level <= 3 ? 0.7 : lvl.level >= 9 ? 1.15 : 1;
  let t = base * Math.exp(randn() * 0.5);
  if (ply >= 10 && !recapture && Math.random() < 0.1) t *= 2.3; // a long think now and then
  t = Math.min(7000, Math.max(300, t));
  if (clockLeft != null) t = Math.min(t, Math.max(120, clockLeft / 28 + inc * 800));
  return t;
}

/** Bot level closest to a rating. */
function levelFor(rating: number) {
  return BOT_LEVELS.slice(0, 10).reduce((best, l) => (Math.abs(l.elo - rating) < Math.abs(best.elo - rating) ? l : best));
}

function newGame(you: Side, level: BotLevel, tc?: Tc, fallback = false): BotGame {
  return tc
    ? { you, level, uci: [], tc, clock: { w: tc.initial * 1000, b: tc.initial * 1000 }, turnStart: Date.now(), fallback }
    : { you, level, uci: [], fallback };
}

/** Appends a move and charges the mover's clock (clocks start after each side's first move). */
function withMove(g: BotGame, uci: string): BotGame {
  if (!g.tc || !g.clock) return { ...g, uci: [...g.uci, uci] };
  const side: Side = g.uci.length % 2 === 0 ? "w" : "b";
  const now = Date.now();
  const clock = { ...g.clock };
  if (g.uci.length >= 2) clock[side] = clock[side] - (now - (g.turnStart ?? now)) + g.tc.increment * 1000;
  return { ...g, uci: [...g.uci, uci], clock, turnStart: now };
}

const onlyKing = (c: Chess, side: Side) => c.board().flat().every((p) => !p || p.color !== side || p.type === "k");

export default function Computer() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [level, setLevel] = useState<BotLevel>(() => BOT_LEVELS[Number(localStorage.getItem("rookery.botLevel") || 3)] || BOT_LEVELS[3]);
  const [color, setColor] = useState<Side | "random">("w");
  const [tcChoice, setTcChoice] = useState<string>(() => localStorage.getItem("rookery.botTc") || "none");
  const [game, setGame] = useState<BotGame | null>(() => {
    try {
      const g = JSON.parse(localStorage.getItem(SAVE_KEY) || "null") as BotGame | null;
      if (g?.clock) g.turnStart = Date.now(); // time spent away from the page doesn't count
      // Saved games keep a copy of their level: use today's settings for that level number.
      if (g?.level) g.level = BOT_LEVELS[g.level.level - 1] ?? g.level;
      return g;
    } catch { return null; }
  });
  const [thinking, setThinking] = useState(false);
  const [saved, setSaved] = useState("");
  const [takebacks, setTakebacks] = useState(true);
  const [now, setNow] = useState(Date.now());
  const engine = useRef<Engine | null>(null);
  const lowWarned = useRef(false);
  const cg = useRef<Api | null>(null);
  // Play a queued premove as soon as the bot has moved; drop it when the game is replaced or taken back.
  const plies = game?.uci.length ?? 0;
  const prevPlies = useRef(plies);
  useEffect(() => {
    const back = plies < prevPlies.current;
    prevPlies.current = plies;
    if (!game || back || plies === 0) { cg.current?.cancelPremove(); return; }
    if ((plies % 2 === 0 ? "w" : "b") === game.you) cg.current?.playPremove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plies]);

  useEffect(() => {
    engine.current = new Engine();
    return () => engine.current?.destroy();
  }, []);

  // Coming from Play online when nobody else was looking for a game: /computer?tc=180+2&rating=1234
  useEffect(() => {
    const q = params.get("tc");
    if (!q) return;
    const [i, inc] = q.split(/[+ ]/).map(Number);
    const rating = Number(params.get("rating"));
    const lvl = Number.isFinite(rating) && rating > 0 ? levelFor(rating) : level;
    if (Number.isFinite(i) && i > 0 && Number.isFinite(inc)) {
      setLevel(lvl);
      setGame(newGame(Math.random() < 0.5 ? "w" : "b", lvl, { initial: i, increment: inc }, true));
      setResigned(false); setSaved(""); lowWarned.current = false;
      sound.start();
    }
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chess = useMemo(() => {
    const c = new Chess();
    for (const u of game?.uci || []) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return c;
  }, [game?.uci.join(",")]);
  const san = useMemo(() => chess.history(), [chess]);

  useEffect(() => {
    if (game) localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    else localStorage.removeItem(SAVE_KEY);
  }, [game]);

  const turn = chess.turn() as Side;
  const clocksRunning = !!game?.clock && game.uci.length >= 2 && !game.flag;
  const left = (side: Side) => {
    if (!game?.clock) return 0;
    const base = game.clock[side];
    return clocksRunning && side === turn ? base - (now - (game.turnStart ?? now)) : base;
  };

  const over = chess.isGameOver() || !!game?.flag;
  const [resigned, setResigned] = useState(false);
  const boardResult = !chess.isGameOver() ? null : chess.isCheckmate() ? (chess.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2";
  const flagResult = game?.flag ? (onlyKing(chess, game.flag === "w" ? "b" : "w") ? "1/2-1/2" : game.flag === "w" ? "0-1" : "1-0") : null;
  const finalResult = resigned && game ? (game.you === "w" ? "0-1" : "1-0") : boardResult || flagResult;
  const termination = !finalResult ? "" : resigned ? "resignation" : game?.flag ? (flagResult === "1/2-1/2" ? "timeout vs insufficient material" : "timeout")
    : chess.isCheckmate() ? "checkmate" : chess.isStalemate() ? "stalemate" : chess.isThreefoldRepetition() ? "repetition" : chess.isInsufficientMaterial() ? "insufficient material" : "50-move rule";
  const winner: Side | null = finalResult === "1-0" ? "w" : finalResult === "0-1" ? "b" : null;
  const [cardOpen, setCardOpen] = useState(false);
  useEffect(() => { setCardOpen(!!finalResult); }, [finalResult]);

  // Clock ticking and flag fall
  useEffect(() => {
    if (!game?.clock || finalResult) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [!!game?.clock, finalResult]);
  useEffect(() => {
    if (!game?.clock || finalResult || !clocksRunning) return;
    if (left(turn) <= 0) setGame((g) => (g ? { ...g, flag: turn, clock: { ...g.clock!, [turn]: 0 } } : g));
    if (turn === game.you && left(turn) < 10_000 && game.tc!.initial >= 60 && !lowWarned.current) { lowWarned.current = true; sound.lowTime(); }
  });

  // Engine's turn
  useEffect(() => {
    if (!game || over || resigned || chess.turn() === game.you || !engine.current) return;
    let cancelled = false;
    setThinking(true);
    const fen = chess.fen();
    const lvl = game.level;
    const started = Date.now();
    const target = thinkTime(chess, lvl, game.clock && game.uci.length >= 2 ? left(turn) : null, game.tc?.increment ?? 0);
    (async () => {
      let move: string;
      if (lvl.style) move = pickMove(await engine.current!.candidates(fen, lvl.style.depth), lvl.style).move;
      else move = await engine.current!.bestMove(fen, { ...lvl, movetime: Math.round(Math.min(lvl.movetime, Math.max(80, target * 0.8))) });
      await new Promise((r) => setTimeout(r, Math.max(0, target - (Date.now() - started))));
      if (cancelled) return;
      setThinking(false);
      setGame((g) => (g && !g.flag && g.uci.length === chess.history().length ? withMove(g, move) : g));
    })();
    return () => { cancelled = true; setThinking(false); };
  }, [game?.uci.length, over, resigned]);

  useEffect(() => {
    if (san.length) playMoveSound(san[san.length - 1]);
  }, [san.length]);

  useEffect(() => {
    if (!finalResult || !game) return;
    sound.end();
    if (user && !user.guest && game.uci.length >= 4) {
      const bot = `Computer (level ${game.level.level})`;
      const headers: Record<string, string> = { Event: "Game vs computer", Site: "Rookery", Date: new Date().toISOString().slice(0, 10).replace(/-/g, "."), White: game.you === "w" ? user.username : bot, Black: game.you === "b" ? user.username : bot };
      if (game.tc) headers.TimeControl = `${game.tc.initial}+${game.tc.increment}`;
      api("/games/computer", { body: { pgn: buildPgn(headers, san, finalResult), result: finalResult, color: game.you, level: game.level.level } }).then(() => setSaved("Saved to your game history.")).catch(() => undefined);
    }
  }, [finalResult]);

  const start = () => {
    const you = color === "random" ? (Math.random() < 0.5 ? "w" : "b") : color;
    localStorage.setItem("rookery.botLevel", String(level.level - 1));
    localStorage.setItem("rookery.botTc", tcChoice);
    const tc = QUICK_TCS.find((t) => `${t.initial}+${t.increment}` === tcChoice);
    setResigned(false); setSaved(""); lowWarned.current = false;
    setGame(newGame(you, level, tc));
    sound.start();
  };
  const again = () => {
    if (!game) return;
    setResigned(false); setSaved(""); lowWarned.current = false;
    setGame(newGame(game.you === "w" ? "b" : "w", game.level, game.tc));
    sound.start();
  };

  const takeback = () => {
    if (!game || thinking) return;
    // Undo the bot's reply and your move
    const n = chess.turn() === game.you ? 2 : 1;
    setGame({ ...game, uci: game.uci.slice(0, Math.max(0, game.uci.length - n)) });
  };

  if (!game) {
    return (
      <div className="page">
        <h1>Play the computer</h1>
        <p className="muted">Stockfish runs on your device, so it works offline.</p>
        <div className="level-grid">
          {BOT_LEVELS.map((l) => (
            <button key={l.level} className={`level ${l.level === level.level ? "selected" : ""}`} onClick={() => setLevel(l)}>
              <strong>{l.level}. {l.name}</strong>
              <span>about {l.elo}</span>
            </button>
          ))}
        </div>
        <div className="row gap wrap">
          <label>Your colour{" "}
            <select value={color} onChange={(e) => setColor(e.target.value as any)}>
              <option value="w">White</option><option value="b">Black</option><option value="random">Random</option>
            </select>
          </label>
          <label>Clock{" "}
            <select value={tcChoice} onChange={(e) => setTcChoice(e.target.value)}>
              <option value="none">No clock</option>
              {QUICK_TCS.map((t) => <option key={`${t.initial}+${t.increment}`} value={`${t.initial}+${t.increment}`}>{tcLabel(t)}</option>)}
            </select>
          </label>
          {tcChoice === "none" && <label className="check"><input type="checkbox" checked={takebacks} onChange={(e) => setTakebacks(e.target.checked)} /> Allow takebacks</label>}
          <button className="btn btn-primary" onClick={start}>Play level {level.level}</button>
        </div>
      </div>
    );
  }

  const last = game.uci[game.uci.length - 1];
  const myTurn = chess.turn() === game.you && !finalResult;
  const botSide: Side = game.you === "w" ? "b" : "w";
  const clockEl = (side: Side) => game.clock && <div className={`clock ${left(side) < 20_000 ? "low" : ""}`}>{formatClock(left(side))}</div>;
  const running = (side: Side) => (clocksRunning && !finalResult && turn === side ? "running" : "");
  return (
    <div className="game-layout">
      <div className="board-col">
        <div className={`player-bar ${running(botSide)}`}>
          <div className="pname"><span className="avatar bot"><Icon name="bot" size={22} /></span><span>Computer: {game.level.name} (level {game.level.level})</span><span className="muted">{game.level.elo}</span><Captured fen={chess.fen()} side={botSide} />{thinking && <span className="muted">thinking…</span>}</div>
          {clockEl(botSide)}
        </div>
        <Board
          fen={chess.fen()}
          orientation={sideOf(game.you)}
          turnColor={sideOf(chess.turn())}
          movableColor={!finalResult ? sideOf(game.you) : undefined}
          dests={myTurn ? dests(chess) : undefined}
          premove={!finalResult}
          apiRef={(a) => (cg.current = a)}
          lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined}
          check={chess.inCheck()}
          isPromotion={(f, t) => isPromotion(chess, f, t)}
          end={finalResult ? { winner, termination } : null}
          onMove={(uci) => {
            try { new Chess(chess.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return; }
            setGame((g) => (g ? withMove(g, uci) : g));
          }}
        />
        <div className={`player-bar ${running(game.you)}`}>
          <div className="pname"><span className="avatar">{(user?.username || "Y")[0].toUpperCase()}</span><span>{user?.username || "You"}</span><Captured fen={chess.fen()} side={game.you} /></div>
          {clockEl(game.you)}
        </div>
        {cardOpen && finalResult && (
          <GameOverCard
            title={!winner ? "Draw" : winner === game.you ? "You won!" : "You lost"}
            subtitle={({ checkmate: "by checkmate", resignation: "by resignation", timeout: "on time", "timeout vs insufficient material": "time out, but no mating material" } as Record<string, string>)[termination] || `by ${termination}`}
            tone={!winner ? "draw" : winner === game.you ? "win" : "loss"}
            winner={winner}
            players={(["w", "b"] as const).map((c) => c === game.you
              ? { name: user?.username || "You", side: c }
              : { name: game.level.name, side: c, rating: game.level.elo, bot: true }) as any}
            reviewTo={`/analysis?pgn=${encodeURIComponent(san.join(" "))}&review=1`}
            actions={[{ label: "Rematch", onClick: again }, { label: "New game", onClick: () => setGame(null) }]}
            onClose={() => setCardOpen(false)}
          />
        )}
      </div>
      <aside className="side-panel card">
        {game.fallback && !finalResult && (
          <p className="small muted bot-fallback">Nobody else was looking for a {game.tc ? tcLabel(game.tc) : ""} game, so you're playing the computer instead. This game is unrated. <Link to="/play">Search again</Link></p>
        )}
        {finalResult && (
          <div className="result">
            <strong>{finalResult}</strong>{" "}
            <span>{resigned ? "You resigned" : game.flag ? (flagResult === "1/2-1/2" ? "Time out, draw (no mating material)" : game.flag === game.you ? "You ran out of time" : "The computer ran out of time") : chess.isCheckmate() ? "Checkmate" : chess.isStalemate() ? "Stalemate" : chess.isThreefoldRepetition() ? "Draw by repetition" : chess.isInsufficientMaterial() ? "Draw, insufficient material" : "Draw"}</span>
            {saved && <p className="small muted">{saved}</p>}
          </div>
        )}
        <MoveList san={san} current={san.length} />
        <div className="actions">
          {!finalResult && takebacks && !game.tc && <button className="btn" onClick={takeback} disabled={thinking || game.uci.length === 0}>Take back</button>}
          {!finalResult && <button className="btn" onClick={() => confirm("Resign?") && setResigned(true)}>Resign</button>}
          {finalResult && <button className="btn btn-primary" onClick={again}>Play again</button>}
          {finalResult && game.fallback && <Link className="btn" to="/play">Look for a person</Link>}
          <Link className="btn" to={`/analysis?pgn=${encodeURIComponent(san.join(" "))}`}>Analyse</Link>
          <button className="btn btn-ghost" onClick={() => setGame(null)}>New game</button>
        </div>
      </aside>
    </div>
  );
}
