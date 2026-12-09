import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { categoryLabel, tcLabel } from "../lib/chess";
import { emitAck } from "../lib/socket";

export default function Challenge() {
  const { id } = useParams();
  const { user, ensureIdentity } = useAuth();
  const nav = useNavigate();
  const [ch, setCh] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    ensureIdentity().then(() => emitAck("challenge:get", { id })).then((r) => (r.error ? setError(r.error) : setCh(r.challenge))).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const accept = async () => {
    const r = await emitAck("challenge:accept", { id }).catch((e) => ({ error: e.message }));
    if (r.error) setError(r.error);
    else nav(`/game/${r.id}`);
  };

  return (
    <div className="page narrow">
      <h1>Challenge</h1>
      {error && <p className="error">{error} <Link to="/play">Find another game</Link></p>}
      {ch && (
        <div className="card stack">
          <p><strong>{ch.from.username}</strong> ({ch.from.rating}) invites you to a {ch.rated ? "rated" : "casual"} {categoryLabel(ch.tc.initial, ch.tc.increment).toLowerCase()} game, {tcLabel(ch.tc)}.</p>
          <p className="muted">You play {ch.color === "random" ? "a random colour" : ch.color === "w" ? "Black" : "White"}.</p>
          {ch.rated && user?.guest ? <p><Link to={`/login?next=/challenge/${id}`}>Log in</Link> to accept a rated game.</p> : <button className="btn btn-primary" onClick={accept}>Accept and play</button>}
        </div>
      )}
    </div>
  );
}
