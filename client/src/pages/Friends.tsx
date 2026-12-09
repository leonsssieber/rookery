import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tcLabel } from "../lib/chess";
import { emitAck, getSocket } from "../lib/socket";
import { QUICK_TCS, savedTc } from "./PlayOnline";

interface Friend { username: string; country: string; since: number; blitz: number; rapid: number; online: boolean }
interface Req { username: string; via: string; at: number }

const tcKey = (t: { initial: number; increment: number }) => `${t.initial}+${t.increment}`;

export default function Friends() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [data, setData] = useState<{ friends: Friend[]; incoming: Req[]; outgoing: Req[] } | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const [cc, setCc] = useState<{ names: string[]; suggestions: { username: string; games: number }[] } | null>(null);
  const [ccText, setCcText] = useState("");
  const [ccMsg, setCcMsg] = useState("");
  const [tc, setTc] = useState(savedTc);
  const [waiting, setWaiting] = useState<{ id: string; to: string } | null>(null);

  const load = () => api("/friends").then(setData).catch((e) => setError(e.message));
  const loadCc = () => api("/friends/chesscom").then((r) => { setCc(r); setCcText(r.names.join("\n")); }).catch(() => undefined);

  useEffect(() => {
    if (!user || user.guest) return;
    void load(); void loadCc();
    const s = getSocket();
    const onUpdate = () => { void load(); };
    const onDeclined = ({ by }: { by: string }) => { setWaiting(null); setError(`${by} declined the challenge.`); };
    s.on("friends:update", onUpdate);
    s.on("challenge:declined", onDeclined);
    const t = setInterval(load, 30_000); // online dots
    return () => { s.off("friends:update", onUpdate); s.off("challenge:declined", onDeclined); clearInterval(t); };
  }, [user?.id]);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(() => api(`/users-search?q=${encodeURIComponent(q.trim())}`).then((r) => setFound(r.users.filter((u: string) => u.toLowerCase() !== user?.username.toLowerCase()))).catch(() => setFound([])), 200);
    return () => clearTimeout(t);
  }, [q]);

  // Leaving the page cancels a challenge nobody answered yet.
  useEffect(() => () => { if (waiting) getSocket().emit("challenge:cancel", { id: waiting.id }); }, [waiting]);

  if (!user || user.guest) return <div className="page narrow"><h1>Friends</h1><p><Link to="/login?next=/friends">Log in</Link> or <Link to="/register">sign up</Link> to add friends.</p></div>;

  const act = async (path: string, username: string) => {
    setError("");
    try { await api(path, { body: { username } }); await load(); void loadCc(); } catch (e: any) { setError(e.message); }
  };
  const challenge = async (to: string) => {
    setError("");
    const r = await emitAck("challenge:create", { tc, color: "random", rated: false, to }).catch((e) => ({ error: e.message }));
    if (r.error) return setError(r.error);
    setWaiting({ id: r.id, to });
  };
  const saveCc = async () => {
    setCcMsg("");
    try {
      const r = await api("/friends/chesscom", { method: "PUT", body: { names: ccText } });
      setCcMsg(r.matched ? `Saved ${r.saved} names. ${r.matched} of them already play here: check your friends and requests.` : `Saved ${r.saved} names. You'll be matched as soon as one of them verifies their chess.com account here.`);
      await load(); void loadCc();
    } catch (e: any) { setCcMsg(e.message); }
  };

  return (
    <div className="page friends-page">
      <h1 className="panel-head left"><Icon name="friends" size={26} /> Friends</h1>
      {error && <p className="error">{error}</p>}

      <section className="card">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input placeholder="Find a player by username" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a player" />
        </div>
        {found.length > 0 && (
          <ul className="friend-list">
            {found.map((u) => (
              <li key={u}><Link to={`/@/${u}`} className="friend-name"><span className="avatar sm">{u[0].toUpperCase()}</span>{u}</Link>
                <button className="btn btn-sm" onClick={() => act("/friends/request", u).then(() => setQ(""))}><Icon name="addUser" size={16} /> Add</button></li>
            ))}
          </ul>
        )}
      </section>

      {data && data.incoming.length > 0 && (
        <section className="card">
          <h2>Friend requests <span className="count-badge">{data.incoming.length}</span></h2>
          <ul className="friend-list">
            {data.incoming.map((r) => (
              <li key={r.username}>
                <Link to={`/@/${r.username}`} className="friend-name"><span className="avatar sm">{r.username[0].toUpperCase()}</span>{r.username}
                  {r.via === "chesscom" && <span className="muted small"> · knows you from chess.com</span>}</Link>
                <span className="row gap">
                  <button className="btn btn-sm btn-primary" onClick={() => act("/friends/accept", r.username)}>Accept</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => act("/friends/remove", r.username)}>Decline</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="row between wrap">
          <h2>Your friends {data && <span className="muted small">{data.friends.length}</span>}</h2>
          {data && data.friends.some((f) => f.online) && (
            <label className="small row gap">Challenge time
              <select value={tcKey(tc)} onChange={(e) => setTc(QUICK_TCS.find((t) => tcKey(t) === e.target.value) || tc)}>
                {QUICK_TCS.map((t) => <option key={tcKey(t)} value={tcKey(t)}>{tcLabel(t)}</option>)}
              </select>
            </label>
          )}
        </div>
        {!data ? <p className="muted small">Loading…</p> : data.friends.length === 0 ? (
          <p className="muted small">No friends yet. Search for a player above, use the Add friend button on someone's profile, or bring your chess.com friends below.</p>
        ) : (
          <ul className="friend-list">
            {data.friends.map((f) => (
              <li key={f.username}>
                <Link to={`/@/${f.username}`} className="friend-name">
                  <span className="avatar sm">{f.username[0].toUpperCase()}<i className={`online-dot ${f.online ? "on" : ""}`} title={f.online ? "Online" : "Offline"} /></span>
                  {f.username} <span className="muted small">Blitz {f.blitz} · Rapid {f.rapid}</span>
                </Link>
                <span className="row gap">
                  {waiting?.to === f.username ? (
                    <><span className="small muted">Waiting for {f.username}…</span><button className="btn btn-sm btn-ghost" onClick={() => { getSocket().emit("challenge:cancel", { id: waiting.id }); setWaiting(null); }}>Cancel</button></>
                  ) : f.online ? (
                    <button className="btn btn-sm btn-primary" disabled={!!waiting} onClick={() => challenge(f.username)}>Challenge</button>
                  ) : <span className="small muted">Offline</span>}
                  <button className="btn btn-sm btn-ghost" onClick={() => nav(`/@/${f.username}`)} aria-label={`${f.username}'s profile`}><Icon name="next" size={16} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
        {data && data.outgoing.length > 0 && (
          <p className="small muted sent-line">Sent: {data.outgoing.map((r, i) => (
            <span key={r.username}>{i > 0 && ", "}<Link to={`/@/${r.username}`}>{r.username}</Link> <button className="link-btn" onClick={() => act("/friends/remove", r.username)}>cancel</button></span>
          ))}</p>
        )}
      </section>

      <section className="card">
        <h2>Friends from chess.com</h2>
        {cc && cc.suggestions.length > 0 && (
          <>
            <p className="small">People you played on chess.com who are here too:</p>
            <ul className="friend-list">
              {cc.suggestions.map((s) => (
                <li key={s.username}><Link to={`/@/${s.username}`} className="friend-name"><span className="avatar sm">{s.username[0].toUpperCase()}</span>{s.username} <span className="muted small">{s.games} {s.games === 1 ? "game" : "games"}</span></Link>
                  <button className="btn btn-sm" onClick={() => act("/friends/request", s.username)}><Icon name="addUser" size={16} /> Add</button></li>
              ))}
            </ul>
          </>
        )}
        <p className="small muted">chess.com doesn't share friend lists, so paste your chess.com friends' usernames here (one per line). When one of them links and verifies that chess.com account on Rookery, you're matched: friends right away if they listed you too, otherwise they get a friend request. Only you can see this list.</p>
        <textarea rows={4} value={ccText} onChange={(e) => setCcText(e.target.value)} placeholder={"magnuscarlsen\nhikaru"} aria-label="Your chess.com friends' usernames" />
        <div className="row gap wrap">
          <button className="btn btn-sm" onClick={saveCc}>Save list</button>
          {ccMsg && <span className="small">{ccMsg}</span>}
        </div>
        {!user.guest && <p className="small muted">Your own chess.com link is in <Link to="/settings">Settings</Link>.</p>}
      </section>
    </div>
  );
}
