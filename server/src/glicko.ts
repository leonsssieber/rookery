// Glicko-2 rating system (Mark Glickman, public domain algorithm).
// Each game is treated as its own rating period, like most online chess sites.

const TAU = 0.5;
const SCALE = 173.7178;

export interface Rating { rating: number; rd: number; vol: number }

export const DEFAULT_RATING: Rating = { rating: 1500, rd: 350, vol: 0.06 };

function g(phi: number) { return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI)); }
function E(mu: number, muJ: number, phiJ: number) { return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ))); }

/** score: 1 win, 0.5 draw, 0 loss (from the player's view) */
export function updateRating(player: Rating, opp: Rating, score: number): Rating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const muJ = (opp.rating - 1500) / SCALE;
  const phiJ = opp.rd / SCALE;

  const gJ = g(phiJ);
  const e = E(mu, muJ, phiJ);
  const v = 1 / (gJ * gJ * e * (1 - e));
  const delta = v * gJ * (score - e);

  // Volatility iteration (Illinois algorithm)
  const a = Math.log(player.vol * player.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * Math.pow(phi * phi + v + ex, 2)) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else { fA = fA / 2; }
    B = C; fB = fC;
  }
  const newVol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newVol * newVol);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * gJ * (score - e);

  return {
    rating: Math.max(100, newMu * SCALE + 1500),
    rd: Math.min(350, Math.max(45, newPhi * SCALE)),
    vol: newVol,
  };
}
