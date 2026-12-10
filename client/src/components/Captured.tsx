// The pieces one side has taken, and how many points it is ahead (pawn 1, knight 3, bishop 3, rook 5, queen 9).
// Worked out from the position, so it is right in any game, any replayed move and after promotions.
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen" };
const ORDER = ["p", "n", "b", "r", "q"];

export function material(fen: string) {
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 } as Record<string, number>, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } as Record<string, number> };
  for (const ch of fen.split(" ")[0]) {
    const t = ch.toLowerCase();
    if (!(t in START)) continue;
    count[ch === t ? "b" : "w"][t]++;
  }
  const points = (c: "w" | "b") => ORDER.reduce((s, t) => s + count[c][t] * VALUE[t], 0);
  return { count, diff: points("w") - points("b") };
}

/** Pieces `side` has captured (so shown in the opponent's colour), plus "+N" when `side` is ahead. */
export function Captured({ fen, side }: { fen: string; side: "w" | "b" }) {
  const { count, diff } = material(fen);
  const opp = side === "w" ? "b" : "w";
  const lead = side === "w" ? diff : -diff;
  const groups = ORDER.map((t) => ({ t, n: Math.max(0, START[t] - count[opp][t]) })).filter((g) => g.n > 0);
  if (!groups.length && lead <= 0) return null;
  const color = opp === "w" ? "white" : "black";
  const label = groups.map((g) => `${g.n} ${ROLE[g.t]}${g.n > 1 ? "s" : ""}`).join(", ");
  return (
    <span className="captured cg-wrap" aria-label={`Captured: ${label || "nothing"}${lead > 0 ? `, ${lead} points ahead` : ""}`}>
      {groups.map((g) => (
        <span key={g.t} className="cap-group">
          {Array.from({ length: g.n }, (_, i) => <piece key={i} className={`${ROLE[g.t]} ${color}`} />)}
        </span>
      ))}
      {lead > 0 && <span className="cap-lead">+{lead}</span>}
    </span>
  );
}
