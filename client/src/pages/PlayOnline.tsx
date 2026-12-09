import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Board } from "../components/Board";
import { Icon } from "../components/Icon";
import { WEB_URL, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { categoryLabel, tcLabel } from "../lib/chess";
import { emitAck, getSocket } from "../lib/socket";

export const QUICK_TCS = [
  { initial: 60, increment: 0 }, { initial: 120, increment: 1 }, { initial: 180, increment: 0 },
  { initial: 180, increment: 2 }, { initial: 300, increment: 0 }, { initial: 300, increment: 3 },
  { initial: 600, increment: 0 }, { initial: 600, increment: 5 }, { initial: 900, increment: 10 },
  { initial: 1800, increment: 0 }, { initial: 1800, increment: 20 },
];

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const CATS = ["Bullet", "Blitz", "Rapid", "Classical"] as const;
const CAT_ICON: Record<string, string> = { Bullet: "bullet", Blitz: "bolt", Rapid: "timer", Classical: "hourglass" };
const TC_KEY = "rookery.tc";
const FALLBACK_AFTER = 12;   // seconds of searching alone before the computer is offered
const FALLBACK_COUNTDOWN = 5;
const tcKey = (tc: { initial: number; increment: number }) => `${tc.initial}+${tc.increment}`;
export function savedTc() {
  const v = localStorage.getItem(TC_KEY);
  return QUICK_TCS.find((tc) => tcKey(tc) === v) ?? QUICK_TCS[6];
}

export default function PlayOnline() {
  const { user, ensureIdentity } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const registered = !!user && !user.guest;
  const [rated, setRated] = useState(true);
  const [seeking, setSeeking] = useState<{ initial: number; increment: number } | null>(null);
  const [since, setSince] = useState(0);
  const [stats, setStats] = useState<{ online: number; playing: number; seeking: number } | null>(null);
  const [error, setError] = useState("");

  const [tc, setTc] = useState(savedTc);
  const [picking, setPicking] = useState(false);
  const [friendOpen, setFriendOpen] = useState(false);
  const pick = (t: { initial: number; increment: number }) => { setTc(t); localStorage.setItem(TC_KEY, tcKey(t)); setPicking(false); if (seeking) cancel(); };

  // friend challenge
  const [cColor, setCColor] = useState<"random" | "w" | "b">("random");
  const [cRated, setCRated] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);

  // The game server only accepts a session, so open a guest one right away: otherwise the lobby
  // would say "Connecting…" until the first click.
  useEffect(() => {
    if (!user) ensureIdentity().catch(() => setError("Couldn't reach the game server. Check your connection and reload."));
  }, [user, ensureIdentity]);

  useEffect(() => {
    if (!user) return;
    const s = getSocket();
    const onStats = (st: any) => setStats(st);
    s.on("lobby:stats", onStats);
    return () => {
      s.off("lobby:stats", onStats);
      s.emit("seek:cancel");
    };
  }, [user?.id]);

  useEffect(() => {
    if (!seeking) return;
    const t = setInterval(() => setSince((x) => x + 1), 1000);
    // The server forgets seeks when the connection drops: seek again after a reconnect.
    const s = getSocket();
    const reseek = () => s.emit("seek:start", { tc: seeking, rated: rated && registered });
    s.on("connect", reseek);
    return () => { clearInterval(t); s.off("connect", reseek); };
  }, [seeking]);

  const seek = async (tc: { initial: number; increment: number }) => {
    setError("");
    if (seeking && seeking.initial === tc.initial && seeking.increment === tc.increment) return cancel();
    await ensureIdentity();
    const r = await emitAck("seek:start", { tc, rated: rated && registered }).catch((e) => ({ error: e.message }));
    if (r.error) return setError(r.error);
    setSince(0);
    setKeepWaiting(false);
    setSeeking(tc);
  };
  // Quick-game tiles on the home page link here with ?seek=initial+increment
  useEffect(() => {
    const q = params.get("seek");
    if (!q) return;
    const [i, inc] = q.split(/[+ ]/).map(Number);
    if (Number.isFinite(i) && Number.isFinite(inc)) void seek({ initial: i, increment: inc });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cancel = () => { getSocket().emit("seek:cancel"); setSeeking(null); };

  // Nobody else looking for a game? After a short wait, offer the computer instead, with a
  // countdown the player can stop. The bot is always shown as the computer, never as a person.
  const [keepWaiting, setKeepWaiting] = useState(false);
  const [offerAt, setOfferAt] = useState<number | null>(null);
  const alone = !!stats && stats.seeking <= 1;
  useEffect(() => {
    if (seeking && !keepWaiting && alone && since >= FALLBACK_AFTER) { if (offerAt === null) setOfferAt(since); }
    else if (offerAt !== null) setOfferAt(null);
  }, [since, alone, seeking, keepWaiting]);
  const countdown = offerAt === null ? null : FALLBACK_COUNTDOWN - (since - offerAt);
  const playBot = async () => {
    if (!seeking) return;
    const t = seeking;
    cancel();
    let rating: number | undefined;
    if (registered) {
      const me = await api<any>("/me").catch(() => null);
      rating = me?.ratings?.[categoryLabel(t.initial, t.increment).toLowerCase()]?.rating;
    }
    nav(`/computer?tc=${t.initial}%2B${t.increment}${rating ? `&rating=${rating}` : ""}`);
  };
  useEffect(() => { if (countdown !== null && countdown <= 0) void playBot(); }, [countdown]);

  const createChallenge = async () => {
    setError("");
    await ensureIdentity();
    const r = await emitAck("challenge:create", { tc, color: cColor, rated: cRated && registered }).catch((e) => ({ error: e.message }));
    if (r.error) return setError(r.error);
    setChallengeId(r.id);
  };
  const challengeUrl = challengeId ? `${WEB_URL}/challenge/${challengeId}` : "";

  useEffect(() => () => { if (challengeId) getSocket().emit("challenge:cancel", { id: challengeId }); }, [challengeId]);
  void nav;

  const cat = categoryLabel(tc.initial, tc.increment);
  return (
    <div className="game-layout play-layout">
      <div className="board-col">
        <Board fen={START} orientation="white" turnColor="white" />
      </div>

      <aside className="side-panel card play-panel">
        <h1 className="panel-head"><Icon name="play" size={26} /> Play</h1>

        <button className="btn tc-select" aria-expanded={picking} onClick={() => setPicking((x) => !x)}>
          <Icon name={CAT_ICON[cat]} size={22} />
          <span>{tcLabel(tc)} <span className="muted">({cat})</span></span>
          <Icon name="chevron" size={18} />
        </button>

        {picking && (
          <div className="tc-picker">
            {CATS.map((c) => {
              const list = QUICK_TCS.filter((t) => categoryLabel(t.initial, t.increment) === c);
              if (!list.length) return null;
              return (
                <div key={c} className="tc-group">
                  <div className="tc-group-head"><Icon name={CAT_ICON[c]} size={18} /> {c}</div>
                  <div className="tc-row">
                    {list.map((t) => (
                      <button key={tcKey(t)} className={`btn btn-sm tc-opt ${tcKey(t) === tcKey(tc) ? "on" : ""}`} onClick={() => pick(t)}>{tcLabel(t)}</button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button className={`btn btn-primary play-go ${seeking ? "seeking" : ""}`} onClick={() => (seeking ? cancel() : seek(tc))}>
          {seeking ? <>Searching… {since}s<small>Click to cancel</small></> : "Play"}
        </button>
        {registered && (
          <label className="check small play-rated"><input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} disabled={!!seeking} /> Rated game</label>
        )}
        {countdown !== null && (
          <div className="bot-offer small">
            <span>Nobody else is looking for a game right now. Playing the computer in {Math.max(0, countdown)}…</span>
            <div className="row gap">
              <button className="btn btn-sm btn-primary" onClick={() => void playBot()}>Play now</button>
              <button className="btn btn-sm btn-ghost" onClick={() => setKeepWaiting(true)}>Keep waiting</button>
            </div>
          </div>
        )}
        {error && <p className="error small">{error}</p>}

        <div className="play-more">
          <button className={`play-row ${friendOpen ? "open" : ""}`} aria-expanded={friendOpen} onClick={() => setFriendOpen((x) => !x)}>
            <Icon name="handshake" size={22} /> <span>Play a friend</span> <Icon name="chevron" size={16} />
          </button>
          {friendOpen && (
            <div className="friend-box">
              {!challengeId ? (
                <>
                  <div className="row gap wrap">
                    <select aria-label="Your colour" value={cColor} onChange={(e) => setCColor(e.target.value as any)}>
                      <option value="random">Random colour</option><option value="w">White</option><option value="b">Black</option>
                    </select>
                    {registered && <label className="check small"><input type="checkbox" checked={cRated} onChange={(e) => setCRated(e.target.checked)} /> Rated</label>}
                  </div>
                  <button className="btn" onClick={createChallenge}><Icon name="link" size={18} /> Create {tcLabel(tc)} link</button>
                  {registered && <Link className="friends-link" to="/friends">Or challenge someone from your friends list</Link>}
                </>
              ) : (
                <>
                  <input readOnly value={challengeUrl} onFocus={(e) => e.target.select()} aria-label="Challenge link" />
                  <div className="row gap wrap">
                    <button className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(challengeUrl)}>Copy</button>
                    {navigator.share && <button className="btn btn-sm" onClick={() => navigator.share({ title: "Play chess with me on Rookery", url: challengeUrl })}>Share…</button>}
                    <button className="btn btn-sm btn-ghost" onClick={() => { getSocket().emit("challenge:cancel", { id: challengeId }); setChallengeId(null); }}>Cancel</button>
                  </div>
                  <p className="muted small">Waiting for your friend…</p>
                </>
              )}
            </div>
          )}
          <Link className="play-row" to="/computer"><Icon name="bot" size={22} /> <span>Play the computer</span> <Icon name="chevron" size={16} /></Link>
        </div>

        <p className="small muted play-stats">
          {stats ? <><span className="dot" /> {stats.online} online · {stats.playing} playing</> : "Connecting…"}
          {!registered && <> · <Link to="/register">Sign up</Link> for rated games</>}
        </p>
      </aside>
    </div>
  );
}
