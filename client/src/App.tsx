import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, waitForServer } from "./lib/api";
import { tcLabel } from "./lib/chess";
import { emitAck } from "./lib/socket";
import { useAuth } from "./lib/auth";
import { getSocket } from "./lib/socket";
import { Icon } from "./components/Icon";
import Analysis from "./pages/Analysis";
import Challenge from "./pages/Challenge";
import Computer from "./pages/Computer";
import Friends from "./pages/Friends";
import Game from "./pages/Game";
import Home from "./pages/Home";
import Leaderboard from "./pages/Leaderboard";
import { About, Licenses, Privacy, Terms } from "./pages/Legal";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import PlayOnline from "./pages/PlayOnline";
import Profile from "./pages/Profile";
import Puzzles from "./pages/Puzzles";
import Settings from "./pages/Settings";
import Watch from "./pages/Watch";
// Loaded on first visit, to keep the first download small
const Insights = lazy(() => import("./pages/Insights"));
const Coordinates = lazy(() => import("./pages/Coordinates"));
const Lessons = lazy(() => import("./pages/Lessons"));
const Duel = lazy(() => import("./pages/Duel"));

// Sidebar: the four things people come for, the rest folded under "More".
const NAV = [
  { to: "/play", label: "Play", icon: "play" },
  { to: "/puzzles", label: "Puzzles", icon: "puzzle" },
  { to: "/lessons", label: "Lessons", icon: "bulb" },
  { to: "/computer", label: "Computer", icon: "bot" },
];
const NAV_MORE = [
  { to: "/duel", label: "Puzzle Duel", icon: "bolt" },
  { to: "/coordinates", label: "Coordinates", icon: "grid" },
  { to: "/analysis", label: "Analysis", icon: "analysis" },
  { to: "/watch", label: "Watch", icon: "watch" },
  { to: "/leaderboard", label: "Rankings", icon: "trophy" },
];
const SIDE_MORE_KEY = "rookery.sideMore";

export default function App() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [waking, setWaking] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sideMore, setSideMore] = useState(() => localStorage.getItem(SIDE_MORE_KEY) === "open");
  const toggleSideMore = () => setSideMore((o) => { localStorage.setItem(SIDE_MORE_KEY, o ? "closed" : "open"); return !o; });
  const { pathname } = useLocation();
  useEffect(() => setMoreOpen(false), [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMoreOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  useEffect(() => {
    waitForServer(() => setWaking(true)).then(() => setWaking(false));
  }, []);

  // If the server says we have a running game (e.g. after a reload), offer to go back.
  const [activeGame, setActiveGame] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    const s = getSocket();
    const onActive = ({ id }: { id: string }) => setActiveGame(id);
    const onStart = ({ id }: { id: string }) => navigate(`/game/${id}`);
    s.on("game:active", onActive);
    s.on("game:start", onStart);
    return () => { s.off("game:active", onActive); s.off("game:start", onStart); };
  }, [user, navigate]);

  // Friends: request count for the nav badge, and challenges from friends.
  const registered = !!user && !user.guest;
  const [requests, setRequests] = useState(0);
  const [incoming, setIncoming] = useState<{ id: string; from: string; rating: number; tc: { initial: number; increment: number }; rated: boolean } | null>(null);
  useEffect(() => {
    if (!registered) { setRequests(0); return; }
    const refresh = () => api("/friends/count").then((r) => setRequests(r.incoming)).catch(() => undefined);
    void refresh();
    const s = getSocket();
    const onChallenge = (c: any) => setIncoming(c);
    const onGone = ({ id }: { id: string }) => setIncoming((c) => (c?.id === id ? null : c));
    s.on("friends:update", refresh);
    s.on("challenge:incoming", onChallenge);
    s.on("challenge:cancelled", onGone);
    return () => { s.off("friends:update", refresh); s.off("challenge:incoming", onChallenge); s.off("challenge:cancelled", onGone); };
  }, [registered, user?.id]);
  const acceptIncoming = async () => {
    if (!incoming) return;
    const r = await emitAck("challenge:accept", { id: incoming.id }).catch((e) => ({ error: e.message }));
    setIncoming(null);
    if (r.id) navigate(`/game/${r.id}`);
  };
  const declineIncoming = () => { if (incoming) getSocket().emit("challenge:decline", { id: incoming.id }); setIncoming(null); };

  return (
    <div className="app">
      <aside className="sidebar">
        <Link to="/" className="brand" aria-label="Rookery home">
          <img src="/icon.svg" alt="" width={30} height={30} />
          <span>Rookery</span>
        </Link>
        <nav className="nav">
          {NAV.map((n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} />{n.label}</NavLink>)}
          {(() => {
            const more = [...NAV_MORE, ...(registered ? [{ to: "/insights", label: "Insights", icon: "trend" }, { to: "/friends", label: "Friends", icon: "friends" }] : [])];
            // Always show the list while you're on one of its pages, so you can see where you are.
            const open = sideMore || more.some((n) => pathname.startsWith(n.to));
            return (<>
              <button className={`nav-more ${open ? "open" : ""}`} aria-expanded={open} aria-controls="nav-more-list" onClick={toggleSideMore}>
                <Icon name="chevron" />More
                {!open && requests > 0 && <span className="count-badge" aria-label={`${requests} friend requests`}>{requests}</span>}
              </button>
              {open && (
                <div id="nav-more-list" className="nav-more-list">
                  {more.map((n) => (
                    <NavLink key={n.to} to={n.to}><Icon name={n.icon} />{n.label}
                      {n.to === "/friends" && requests > 0 && <span className="count-badge" aria-label={`${requests} friend requests`}>{requests}</span>}
                    </NavLink>
                  ))}
                </div>
              )}
            </>);
          })()}
        </nav>
        <div className="side-user">
          {user && !user.guest ? (
            <>
              <NavLink to={`/@/${user.username}`} className="side-me"><span className="avatar sm">{user.username[0].toUpperCase()}</span>{user.username}</NavLink>
              <NavLink to="/settings"><Icon name="settings" />Settings</NavLink>
              <button className="side-logout" onClick={logout}><Icon name="logout" />Log out</button>
            </>
          ) : (
            <>
              <NavLink to="/settings"><Icon name="settings" />Board settings</NavLink>
              <NavLink to="/register" className="btn btn-primary">Sign up – free</NavLink>
              <NavLink to="/login" className="btn">Log in</NavLink>
            </>
          )}
        </div>
      </aside>

      <main className="main">
        {waking && <div className="banner">Waking up the game server – this takes up to a minute after a quiet period.</div>}
        {activeGame && !location.pathname.includes(activeGame) && (
          <div className="banner banner-action">
            You have a game in progress. <Link to={`/game/${activeGame}`} onClick={() => setActiveGame(null)}>Return to the game</Link>
          </div>
        )}
        {incoming && (
          <div className="banner banner-action challenge-pop" role="alert">
            <span><strong>{incoming.from}</strong> ({incoming.rating}) challenges you to {tcLabel(incoming.tc)}{incoming.rated ? ", rated" : ""}.</span>
            <span className="row gap">
              <button className="btn btn-sm btn-primary" onClick={acceptIncoming}>Play</button>
              <button className="btn btn-sm btn-ghost" onClick={declineIncoming}>Decline</button>
            </span>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/play" element={<PlayOnline />} />
          <Route path="/challenge/:id" element={<Challenge />} />
          <Route path="/game/:id" element={<Game />} />
          <Route path="/computer" element={<Computer />} />
          <Route path="/puzzles" element={<Puzzles />} />
          <Route path="/duel" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Duel /></Suspense>} />
          <Route path="/duel/:id" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Duel /></Suspense>} />
          <Route path="/lessons" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Lessons /></Suspense>} />
          <Route path="/lessons/:id" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Lessons /></Suspense>} />
          <Route path="/coordinates" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Coordinates /></Suspense>} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/watch" element={<Watch />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/@/:name" element={<Profile />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/insights" element={<Suspense fallback={<div className="page muted">Loading…</div>}><Insights /></Suspense>} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/login" element={<Login mode="login" />} />
          <Route path="/register" element={<Login mode="register" />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/licenses" element={<Licenses />} />
          <Route path="/about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        <footer className="footer">
          <span>Rookery is free and open source (GPL-3.0). Puzzles from the Lichess database (CC0). Engine: Stockfish 19.</span>
          <span className="footer-links">
            <Link to="/about">About</Link> <Link to="/privacy">Privacy</Link> <Link to="/terms">Terms</Link> <Link to="/licenses">Licenses</Link>
          </span>
        </footer>
      </main>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end><Icon name="home" size={22} />Home</NavLink>
        <NavLink to="/play"><Icon name="play" size={22} />Play</NavLink>
        <NavLink to="/puzzles"><Icon name="puzzle" size={22} />Puzzles</NavLink>
        <NavLink to="/computer"><Icon name="bot" size={22} />Bots</NavLink>
        <button className={moreOpen ? "active" : ""} aria-expanded={moreOpen} aria-controls="more-sheet" onClick={() => setMoreOpen((o) => !o)}>
          <Icon name="menu" size={22} />More{requests > 0 && <span className="count-badge tab-badge" aria-label={`${requests} friend requests`}>{requests}</span>}
        </button>
      </nav>
      {moreOpen && (
        <div className="more-backdrop" onClick={() => setMoreOpen(false)}>
          <div id="more-sheet" className="more-sheet" role="dialog" aria-label="More" onClick={(e) => e.stopPropagation()}>
            <div className="more-grid">
              {[
                { to: "/duel", label: "Puzzle Duel", icon: "bolt" },
                { to: "/lessons", label: "Lessons", icon: "bulb" },
                { to: "/coordinates", label: "Coordinates", icon: "grid" },
                { to: "/analysis", label: "Analysis", icon: "analysis" },
                { to: "/watch", label: "Watch", icon: "watch" },
                { to: "/leaderboard", label: "Rankings", icon: "trophy" },
                ...(registered ? [{ to: "/insights", label: "Insights", icon: "trend" }, { to: "/friends", label: requests > 0 ? `Friends (${requests})` : "Friends", icon: "friends" }] : []),
              ].map((n) => <NavLink key={n.to} to={n.to}><Icon name={n.icon} size={22} />{n.label}</NavLink>)}
            </div>
            <div className="more-foot">
              {registered ? (
                <>
                  <NavLink to={`/@/${user!.username}`}><Icon name="user" />{user!.username}</NavLink>
                  <NavLink to="/settings"><Icon name="settings" />Settings</NavLink>
                  <button onClick={() => { setMoreOpen(false); logout(); }}><Icon name="logout" />Log out</button>
                </>
              ) : (
                <>
                  <NavLink to="/settings"><Icon name="settings" />Board settings</NavLink>
                  <NavLink to="/login"><Icon name="login" />Log in</NavLink>
                  <NavLink to="/register" className="btn btn-primary">Sign up – free</NavLink>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
