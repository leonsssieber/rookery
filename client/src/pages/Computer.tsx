import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Board } from "../components/Board";
import { MoveList } from "../components/MoveList";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { buildPgn, dests, isPromotion, sideOf } from "../lib/chess";
import { BOT_LEVELS, Engine, type BotLevel } from "../lib/engine";
import { playMoveSound, sound } from "../lib/sound";

const SAVE_KEY = "rookery.computerGame";

export default function Computer() {
  const { user } = useAuth();
  const [level, setLevel] = useState<BotLevel>(() => BOT_LEVELS[Number(localStorage.getItem("rookery.botLevel") || 3)] || BOT_LEVELS[3]);
  const [color, setColor] = useState<"w" | "b" | "random">("w");
  const [game, setGame] = useState<{ you: "w" | "b"; level: BotLevel; uci: string[] } | null>(() => {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); } catch { return null; }
  });
  const [thinking, setThinking] = useState(false);
  const [saved, setSaved] = useState("");
  const [takebacks, setTakebacks] = useState(true);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    engine.current = new Engine();
    return () => engine.current?.destroy();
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

  const over = chess.isGameOver();
  const result = !over ? null : chess.isCheckmate() ? (chess.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2";
  const [resigned, setResigned] = useState(false);
  const finalResult = resigned && game ? (game.you === "w" ? "0-1" : "1-0") : result;

  // Engine's turn
  useEffect(() => {
    if (!game || over || resigned || chess.turn() === game.you || !engine.current) return;
    let cancelled = false;
    setThinking(true);
    const fen = chess.fen();
    const lvl = game.level;
    const started = Date.now();
    (async () => {
      let move: string;
      const legal = chess.moves({ verbose: true });
      if (Math.random() < lvl.randomChance) {
        const m = legal[Math.floor(Math.random() * legal.length)];
        move = m.from + m.to + (m.promotion || "");
      } else move = await engine.current!.bestMove(fen, lvl);
      // Small human-like delay so instant replies don't feel robotic
      const wait = Math.max(0, 350 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      if (cancelled) return;
      setThinking(false);
      setGame((g) => (g && g.uci.length === chess.history().length ? { ...g, uci: [...g.uci, move] } : g));
    })();
    return () => { cancelled = true; };
  }, [game?.uci.length, over, resigned]);

  useEffect(() => {
    if (san.length) playMoveSound(san[san.length - 1]);
  }, [san.length]);

  useEffect(() => {
    if (!finalResult || !game) return;
    sound.end();
    if (user && !user.guest && game.uci.length >= 4) {
      const bot = `Computer (level ${game.level.level})`;
      const pgn = buildPgn({ Event: "Game vs computer", Site: "Rookery", Date: new Date().toISOString().slice(0, 10).replace(/-/g, "."), White: game.you === "w" ? user.username : bot, Black: game.you === "b" ? user.username : bot }, san, finalResult);
      api("/games/computer", { body: { pgn, result: finalResult, color: game.you, level: game.level.level } }).then(() => setSaved("Saved to your game history.")).catch(() => undefined);
    }
  }, [finalResult]);

  const start = () => {
    const you = color === "random" ? (Math.random() < 0.5 ? "w" : "b") : color;
    localStorage.setItem("rookery.botLevel", String(level.level - 1));
    setResigned(false); setSaved("");
    setGame({ you, level, uci: [] });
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
        <p className="muted">Stockfish 19 runs on your device, so this works offline too. Lower levels play deliberately weaker moves.</p>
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
          <label className="check"><input type="checkbox" checked={takebacks} onChange={(e) => setTakebacks(e.target.checked)} /> Allow takebacks</label>
          <button className="btn btn-primary" onClick={start}>Play level {level.level}</button>
        </div>
        <p className="small muted">Strength numbers are rough estimates, not ratings on this site.</p>
      </div>
    );
  }

  const last = game.uci[game.uci.length - 1];
  const myTurn = chess.turn() === game.you && !finalResult;
  return (
    <div className="game-layout">
      <div className="board-col">
        <div className="player-bar"><div className="pname"><span className="avatar bot"><Icon name="bot" size={22} /></span><span>{game.level.name} (level {game.level.level})</span>{thinking && <span className="muted">thinking…</span>}</div></div>
        <Board
          fen={chess.fen()}
          orientation={sideOf(game.you)}
          turnColor={sideOf(chess.turn())}
          movableColor={myTurn ? sideOf(game.you) : undefined}
          dests={myTurn ? dests(chess) : undefined}
          lastMove={last ? [last.slice(0, 2), last.slice(2, 4)] : undefined}
          check={chess.inCheck()}
          isPromotion={(f, t) => isPromotion(chess, f, t)}
          onMove={(uci) => {
            try { new Chess(chess.fen()).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return; }
            setGame({ ...game, uci: [...game.uci, uci] });
          }}
        />
        <div className="player-bar"><div className="pname"><span className="avatar">{(user?.username || "Y")[0].toUpperCase()}</span><span>{user?.username || "You"}</span></div></div>
      </div>
      <aside className="side-panel card">
        {finalResult && (
          <div className="result">
            <strong>{finalResult}</strong>{" "}
            <span>{resigned ? "You resigned" : chess.isCheckmate() ? "Checkmate" : chess.isStalemate() ? "Stalemate" : chess.isThreefoldRepetition() ? "Draw by repetition" : chess.isInsufficientMaterial() ? "Draw, insufficient material" : "Draw"}</span>
            {saved && <p className="small muted">{saved}</p>}
          </div>
        )}
        <MoveList san={san} current={san.length} />
        <div className="actions">
          {!finalResult && takebacks && <button className="btn" onClick={takeback} disabled={thinking || game.uci.length === 0}>Take back</button>}
          {!finalResult && <button className="btn" onClick={() => confirm("Resign?") && setResigned(true)}>Resign</button>}
          {finalResult && <button className="btn btn-primary" onClick={start}>Play again</button>}
          <Link className="btn" to={`/analysis?pgn=${encodeURIComponent(san.join(" "))}`}>Analyse</Link>
          <button className="btn btn-ghost" onClick={() => setGame(null)}>New game</button>
        </div>
      </aside>
    </div>
  );
}
