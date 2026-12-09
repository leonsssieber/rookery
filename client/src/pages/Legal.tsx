// Legal pages. Fill in the operator details in OPERATOR below before publishing.
// These texts are a sensible starting point, not legal advice.
import { Link } from "react-router-dom";

export const OPERATOR = {
  name: "Leon Sieber",
  address: "In Gärten 9, 9320 Frasnacht, Switzerland",
  email: "leonsssieber@gmail.com",
  // Check the exact company names and their data-processing terms (DPA) on render.com and turso.tech:
  host: "Render (render.com, USA) for the server and Turso (turso.tech, USA) for the database",
  transfers: "Both providers are in the USA. Transfers rely on their data processing agreements, which include the Standard Contractual Clauses recognised in Switzerland and the EU.",
  sourceUrl: "https://github.com/leonsssieber/rookery",
  updated: "9 December 2026",
};

export function Privacy() {
  return (
    <div className="page narrow prose">
      <h1>Privacy policy</h1>
      <p className="muted small">Last updated {OPERATOR.updated}</p>
      <h2>Who is responsible</h2>
      <p>{OPERATOR.name}, {OPERATOR.address}. Contact: {OPERATOR.email}.</p>
      <h2>What we store</h2>
      <ul>
        <li><strong>Account:</strong> username, a hashed password (bcrypt; we can't read it), optional bio and country, sign-up date, and your puzzle path progress (points, streaks, and which path puzzles you have already done, so each counts once). Your username, bio and country are public.</li>
        <li><strong>Games and ratings:</strong> moves of the games you play here, results, ratings and puzzle attempts. Games are public on your profile.</li>
        <li><strong>chess.com import (only if you use it):</strong> your chess.com username, title, country, ratings and the games you choose to import, read through chess.com's public API. These are shown on your profile.</li>
        <li><strong>Friends:</strong> your friends, the friend requests you send and receive, and (only if you enter them) the chess.com usernames of your chess.com friends, which we use only to match you with players who verified those chess.com accounts here. Your friends list and that chess.com list are visible only to you. Friends can see when you're online.</li>
        <li><strong>Reports and blocks</strong> you file against other players. Blocking someone also ends a friendship with them.</li>
        <li><strong>On your device:</strong> your login token and preferences (sound, puzzle settings, a guest puzzle rating) in local storage. We use no tracking cookies, no analytics and no ads.</li>
      </ul>
      <p>We don't ask for your email address or real name. Guest players get a random name and nothing is stored about them beyond the games they play.</p>
      <h2>Why (legal basis)</h2>
      <p>To provide the service you signed up for (Art. 6(1)(b) GDPR), and our legitimate interest in keeping play fair and safe (Art. 6(1)(f) GDPR) for reports and rate limiting. Server logs with IP addresses are kept by our host for a short time for security.</p>
      <h2>Where the data is</h2>
      <p>Our providers are {OPERATOR.host}. They process data on our behalf. {OPERATOR.transfers}</p>
      <h2>How long</h2>
      <p>Until you delete your account. You can do that any time in <Link to="/settings">Settings</Link>; it takes effect immediately. Games you played against others remain in their history with your name replaced by "[deleted]".</p>
      <h2>Your rights</h2>
      <p>You can access and download your data (Settings → Download my data), correct it, delete it, object to processing, and complain to a data protection authority. For anything else, write to {OPERATOR.email}.</p>
      <h2>Children</h2>
      <p>You must be at least 13 to create an account (16 where national law requires it, unless a parent agrees).</p>
    </div>
  );
}

export function Terms() {
  return (
    <div className="page narrow prose">
      <h1>Terms of use</h1>
      <p className="muted small">Last updated {OPERATOR.updated}</p>
      <ol>
        <li><strong>The service.</strong> Rookery is a free chess website and app run by {OPERATOR.name}. We try to keep it running but can't promise it always will be, and we may change or end features.</li>
        <li><strong>Your account.</strong> Pick a username that isn't offensive or impersonating someone. Keep your password safe: we have no email for you, so we can't reset it.</li>
        <li><strong>Fair play.</strong> Don't use engines, other people or any other help during rated games, don't manipulate ratings (sandbagging, playing yourself), and don't harass other players. We may reset ratings or close accounts that break these rules.</li>
        <li><strong>Imported data.</strong> Only link a chess.com account that is yours. Imported ratings are marked as unverified until you prove ownership.</li>
        <li><strong>Content.</strong> Games you play here are published on your profile and may be shown to others for viewing and analysis.</li>
        <li><strong>Liability.</strong> The service is provided as is. We aren't liable for lost games, ratings or data, except where the law doesn't allow this to be excluded (for example intent or gross negligence).</li>
        <li><strong>Open source.</strong> The software is licensed under the GNU GPL v3. These terms cover use of the hosted service, not the source code.</li>
        <li><strong>Contact.</strong> {OPERATOR.email}</li>
      </ol>
    </div>
  );
}

export function Licenses() {
  return (
    <div className="page narrow prose">
      <h1>Licenses and credits</h1>
      <p>Rookery is free software under the <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noreferrer">GNU General Public License v3</a>. You can get the complete source code at <a href={OPERATOR.sourceUrl}>{OPERATOR.sourceUrl}</a>.</p>
      <ul>
        <li><strong>Stockfish 19</strong> chess engine, by the Stockfish developers, GPL-3.0. WebAssembly build <em>stockfish.js</em> 19.0.1 ("lite single-threaded") by Nathan Rugg, GPL-3.0. <a href="/engine/COPYING.txt">License text</a>. Corresponding source: <a href="https://github.com/official-stockfish/Stockfish" target="_blank" rel="noreferrer">Stockfish</a> and <a href="https://github.com/nmrugg/stockfish.js/tree/v19.0.1" target="_blank" rel="noreferrer">stockfish.js v19.0.1</a>.</li>
        <li><strong>Puzzles</strong> from the <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noreferrer">Lichess puzzle database</a>, released under CC0 (public domain). Thank you, Lichess.</li>
        <li><strong>Chessground</strong> board library by Lichess, GPL-3.0.</li>
        <li><strong>Opening names</strong> from the <a href="https://github.com/lichess-org/chess-openings" target="_blank" rel="noreferrer">Lichess chess-openings</a> dataset, CC0 (public domain).</li>
        <li><strong>Sounds:</strong> real recordings of chess and board-game pieces from <a href="https://freesound.org" target="_blank" rel="noreferrer">Freesound</a> by Amatsuuu, JJTaynos, taure and el_boss, all CC0 (public domain), edited for Rookery.</li>
        <li><strong>Pieces:</strong> "Rookery" set, drawn from scratch for this site (GPL-3.0-or-later). "Rookery 3D", a lit version of the Merida shapes (GPL-3.0-or-later). "cburnett" by Colin M.L. Burnett, GPL-2.0-or-later. "Merida" by Armando Hernandez Marroquin, GPL-2.0-or-later. "Chessnut" by Alexis Luengas, Apache-2.0. "MP Chess" by Maxime Chupin, GPL-3.0-or-later. Licences as listed in the <a href="https://github.com/lichess-org/lila/blob/master/COPYING.md">Lichess COPYING file</a>.</li>
        <li><strong>chess.js</strong> by Jeff Hlywa, BSD-2-Clause.</li>
        <li><strong>React</strong>, <strong>React Router</strong>, <strong>Socket.IO</strong>, <strong>Express</strong> – MIT License.</li>
        <li><strong>Sounds</strong> are synthesized in the browser; no recordings are used.</li>
      </ul>
      <p className="small muted">Rookery is not affiliated with chess.com or Lichess. chess.com is a trademark of Chess.com, LLC. The chess.com import uses chess.com's public data API.</p>
    </div>
  );
}

export function About() {
  return (
    <div className="page narrow prose">
      <h1>About Rookery</h1>
      <p>Rookery is a chess site where every feature is free: online games with ratings, puzzles at every level, games against Stockfish and computer analysis. There's no premium tier and no limit on puzzles or reviews.</p>
      <p>A rookery is where rooks (the birds) nest – and in chess the rook is the piece that guards the corners.</p>
      <h2>How the ratings work</h2>
      <p>Each time control (bullet, blitz, rapid, classical) and puzzles have their own Glicko-2 rating, starting at 1500. New ratings are provisional, marked with "?", and move faster until about 10–20 games are played.</p>
      <h2>Contact</h2>
      <p>{OPERATOR.name} · {OPERATOR.address} · {OPERATOR.email}</p>
      <p><Link to="/licenses">Licenses and source code</Link> · <Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link></p>
    </div>
  );
}
