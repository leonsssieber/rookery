import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Icon } from "./Icon";

type Relation = "self" | "friends" | "outgoing" | "incoming" | "none" | "blocked";

/** Add / Requested / Accept / Friends button for another player's profile. */
export function FriendButton({ username }: { username: string }) {
  const [rel, setRel] = useState<Relation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);

  useEffect(() => {
    setRel(null);
    api(`/friends/relation/${encodeURIComponent(username)}`).then((r) => setRel(r.relation)).catch(() => setRel(null));
  }, [username]);

  const act = async (path: string) => {
    setBusy(true); setError("");
    try { const r = await api(path, { body: { username } }); setRel(r.relation); } catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  if (!rel || rel === "self" || rel === "blocked") return null;
  return (
    <div className="friend-btn">
      {rel === "none" && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act("/friends/request")}><Icon name="addUser" size={18} /> Add friend</button>}
      {rel === "outgoing" && <button className="btn btn-sm" disabled={busy} onClick={() => act("/friends/remove")} title="Click to cancel the request">Request sent</button>}
      {rel === "incoming" && (
        <>
          <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act("/friends/accept")}><Icon name="check" size={18} /> Accept request</button>
          <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act("/friends/remove")}>Decline</button>
        </>
      )}
      {rel === "friends" && (sure ? (
        <>
          <button className="btn btn-sm" disabled={busy} onClick={() => { setSure(false); void act("/friends/remove"); }}>Remove friend</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setSure(false)}>Keep</button>
        </>
      ) : (
        <button className="btn btn-sm friend-on" onClick={() => setSure(true)} title="Friends">
          <Icon name="friends" size={18} /> Friends
        </button>
      ))}
      {error && <span className="error small">{error}</span>}
    </div>
  );
}
