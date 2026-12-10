// Guided lessons. Each lesson explains one idea on a few positions, lets you find the move
// yourself, then gives practice puzzles with the same theme from the puzzle database.
// Every position and answer is checked with Stockfish by tools/check-lessons.mjs.

export interface LessonStep {
  text: string;
  fen: string;
  /** Interactive step: the learner's move, the reply, the learner's next move... (UCI). Absent = just look. */
  moves?: string[];
  /** Other first moves that are just as good; they finish the step too. */
  also?: string[];
  arrows?: [string, string][];
  squares?: string[];
  /** Board side for look-only steps (interactive steps show the side to move). */
  side?: "white" | "black";
  /** Shown after the step is solved. */
  done?: string;
}
export interface Lesson {
  id: string;
  title: string;
  level: "Beginner" | "Improver";
  summary: string;
  /** Puzzle theme for the practice part, and its rating range. */
  theme: string;
  range: [number, number];
  steps: LessonStep[];
}

export const LESSONS: Lesson[] = [
  {
    id: "free-pieces",
    title: "Take what's free",
    level: "Beginner",
    summary: "Most games between beginners are decided by a piece left undefended. Learn to spot it first.",
    theme: "hangingPiece",
    range: [500, 1200],
    steps: [
      {
        text: "Before every move, ask one question: which of my opponent's pieces can I take, and is anything guarding it? Black's queen has just come out to h4. Look at what the knight on f3 can reach.",
        fen: "rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 3",
        arrows: [["f3", "h4"]],
      },
      {
        text: "Your move. Nothing defends the queen, so take it.",
        fen: "rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 1 3",
        moves: ["f3h4"],
        done: "A whole queen for nothing. It happens more often than you'd think.",
      },
      {
        text: "Now you're Black. White's knight jumped to g5 to attack f7, but count its defenders: none. Which of your pieces can take it?",
        fen: "r1bqkbnr/pppp1ppp/2n5/4p1N1/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 3 3",
        moves: ["d8g5"],
        done: "The queen's diagonal d8–g5 was open because your e-pawn had moved. Keep an eye on long diagonals.",
      },
    ],
  },
  {
    id: "forks",
    title: "Forks: two targets, one move",
    level: "Beginner",
    summary: "A fork attacks two pieces at once. Your opponent can only save one.",
    theme: "fork",
    range: [600, 1300],
    steps: [
      {
        text: "The knight on c7 checks the king and attacks the rook on a8 at the same time. Black must move the king, and the rook is lost. Knights are the best forkers, because their jump can't be blocked.",
        fen: "r3k3/2N5/8/8/8/8/5PPP/6K1 b - - 0 1",
        arrows: [["c7", "e8"], ["c7", "a8"]],
        side: "white",
      },
      {
        text: "Your move. Find the knight jump that checks the king and hits the rook.",
        fen: "r3k3/8/8/1N6/8/8/5PPP/6K1 w - - 0 1",
        moves: ["b5c7", "e8d7", "c7a8"],
        done: "Check first, then collect the rook.",
      },
      {
        text: "Pawns fork too. One step forward attacks both black rooks, and neither can take a pawn that stands diagonally in front of it.",
        fen: "4k3/8/8/2r1r3/8/3P4/8/6K1 w - - 0 1",
        moves: ["d3d4"],
        done: "A pawn for a rook is a great trade. Pawn forks are easy to miss, for both players.",
      },
    ],
  },
  {
    id: "pins",
    title: "Pins: the piece that can't move",
    level: "Beginner",
    summary: "A pinned piece shields something more valuable behind it. Attack it again before it gets free.",
    theme: "pin",
    range: [700, 1400],
    steps: [
      {
        text: "The bishop on b5 pins the knight on c6 to the king on e8. The knight isn't allowed to move, because that would put its own king in check.",
        fen: "4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1",
        arrows: [["b5", "e8"]],
        squares: ["c6"],
      },
      {
        text: "Your move. A pinned piece is a sitting target. Attack it with something cheaper.",
        fen: "4k3/pp3ppp/2n5/1B6/3P4/8/PP3PPP/4K3 w - - 0 1",
        moves: ["d4d5", "a7a6", "d5c6"],
        done: "The knight couldn't run, so a pawn won it.",
      },
      {
        text: "You're Black. White's queen is on the same file as its king. Put a rook on that file.",
        fen: "r4k2/5ppp/8/8/8/2N5/4QPPP/4K3 b - - 0 1",
        moves: ["a8e8"],
        done: "The queen is pinned to the king. The best White can do is give it up for the rook.",
      },
    ],
  },
  {
    id: "skewers",
    title: "Skewers: the pin turned around",
    level: "Beginner",
    summary: "Attack a valuable piece so that when it steps aside, the piece behind it falls.",
    theme: "skewer",
    range: [800, 1500],
    steps: [
      {
        text: "In a skewer the more valuable piece is in front. Here a rook check on the sixth rank forces the king away, and the queen behind it on the same rank is left hanging.",
        fen: "8/8/2k3q1/8/8/8/8/R3K3 w - - 0 1",
        arrows: [["a1", "a6"], ["a6", "g6"]],
      },
      {
        text: "Your move. Check the king along the rank it shares with the queen.",
        fen: "8/8/2k3q1/8/8/8/8/R3K3 w - - 0 1",
        moves: ["a1a6", "c6d5", "a6g6"],
        done: "The king had to move, and the queen was next in line.",
      },
      {
        text: "You're Black. White's king and queen stand on the same rank. Check along it with your rook.",
        fen: "r5k1/5ppp/8/8/8/2K3Q1/8/8 b - - 0 1",
        moves: ["a8a3", "c3d4", "a3g3"],
        done: "Bishops skewer along diagonals, rooks along ranks and files, queens along both.",
      },
    ],
  },
  {
    id: "discovered",
    title: "Discovered attacks",
    level: "Improver",
    summary: "Move one piece out of the way and the piece behind it attacks. Two threats appear at once.",
    theme: "discoveredAttack",
    range: [900, 1600],
    steps: [
      {
        text: "The rook on e1 is aimed at the black king, but its own knight is in the way. When the knight moves, the rook gives check. That is a discovered check: the knight can go anywhere it likes, even to attack something.",
        fen: "4k3/8/8/8/q3N3/8/5PPP/4R1K1 w - - 0 1",
        arrows: [["e1", "e8"]],
        squares: ["e4"],
      },
      {
        text: "Your move. Uncover the check and attack the queen with the same knight move.",
        fen: "4k3/8/8/8/q3N3/8/5PPP/4R1K1 w - - 0 1",
        moves: ["e4c3"],
        also: ["e4c5"],
        done: "Black has to answer the check, and the knight takes the queen next move.",
      },
    ],
  },
  {
    id: "back-rank",
    title: "Back-rank mates",
    level: "Beginner",
    summary: "A king hidden behind its own pawns can be mated by one rook on the back rank.",
    theme: "backRankMate",
    range: [600, 1400],
    steps: [
      {
        text: "Black's king is boxed in by its own pawns on f7, g7 and h7. If a white rook reaches the eighth rank, there's nowhere to go.",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
        squares: ["f7", "g7", "h7"],
      },
      {
        text: "Your move. Mate in one.",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
        moves: ["d1d8"],
        done: "Checkmate. Your own king has the same problem, so at some point push a pawn (h3 or g3) to give it an escape square.",
      },
      {
        text: "You're Black, and White's king has the same weakness.",
        fen: "3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1",
        moves: ["d8d1"],
        done: "Checkmate on the first rank.",
      },
    ],
  },
  {
    id: "mate-in-one",
    title: "Mate in one: check every check",
    level: "Beginner",
    summary: "When the enemy king is short of squares, try every check, and ask where the king can go.",
    theme: "mateIn1",
    range: [500, 1200],
    steps: [
      {
        text: "Your move. The black king is in the corner and your king already covers a7, b7 and c7. Find a queen move that covers the rest.",
        fen: "k7/8/1K6/8/8/8/8/7Q w - - 0 1",
        moves: ["h1h8"],
        also: ["h1b7"],
        done: "Checkmate. Qh8 and Qb7 both work: the king has no square left and nothing can take the queen.",
      },
      {
        text: "Your move. The black king is walled in by its own rook and pawns. Only a knight can reach it.",
        fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1",
        moves: ["g5f7"],
        done: "A smothered mate: the king is trapped by its own pieces.",
      },
    ],
  },
  {
    id: "mate-in-two",
    title: "Mate in two: the rook ladder",
    level: "Improver",
    summary: "Two rooks mate a lone king by taking turns: one cuts off a rank, the other gives check.",
    theme: "mateIn2",
    range: [800, 1600],
    steps: [
      {
        text: "Two rooks work like a ladder. One rook holds a rank so the king can't cross it, the other checks on the next rank. Here a check right away lets the king out. First cut it off.",
        fen: "7k/8/8/8/8/8/R7/1R4K1 w - - 0 1",
        arrows: [["a2", "a7"]],
      },
      {
        text: "Your move. Mate in two: cut off the seventh rank, then check on the eighth.",
        fen: "7k/8/8/8/8/8/R7/1R4K1 w - - 0 1",
        moves: ["a2a7", "h8g8", "b1b8"],
        also: ["b1b7"],
        done: "The quiet first move made the mate possible.",
      },
    ],
  },
  {
    id: "remove-defender",
    title: "Removing the defender",
    level: "Improver",
    summary: "If one piece holds the position together, take it away and the rest collapses.",
    theme: "capturingDefender",
    range: [900, 1700],
    steps: [
      {
        text: "White's queen and bishop both aim at h7. Taking there now fails, because the knight on f6 guards h7. That knight is the only defender.",
        fen: "5rk1/5ppp/5n2/6BQ/8/3B4/5PPP/6K1 w - - 0 1",
        arrows: [["h5", "h7"], ["d3", "h7"]],
        squares: ["f6"],
      },
      {
        text: "Your move. Remove the defender.",
        fen: "5rk1/5ppp/5n2/6BQ/8/3B4/5PPP/6K1 w - - 0 1",
        moves: ["g5f6"],
        done: "With the knight gone, Qxh7 is checkmate next, and Black can't stop it without losing more.",
      },
    ],
  },
  {
    id: "promotion",
    title: "Pawns that become queens",
    level: "Beginner",
    summary: "A pawn that reaches the last rank becomes a queen. In the endgame, that race decides everything.",
    theme: "promotion",
    range: [600, 1400],
    steps: [
      {
        text: "A passed pawn has no enemy pawns in front of it or on the files next to it. Here nothing can stop the b-pawn: it is one step from the end.",
        fen: "8/1P6/8/8/8/8/k7/4K3 w - - 0 1",
        squares: ["b8"],
      },
      {
        text: "Your move. Promote it (choose the queen).",
        fen: "8/1P6/8/8/8/8/k7/4K3 w - - 0 1",
        moves: ["b7b8q"],
        done: "A new queen. In a race, count the moves each pawn needs before you start.",
      },
    ],
  },
  {
    id: "trapped",
    title: "Trapped pieces",
    level: "Beginner",
    summary: "A piece with no safe square is as good as lost. Before you grab something, check the way back.",
    theme: "trappedPiece",
    range: [700, 1400],
    steps: [
      {
        text: "Count the squares Black's knight on f8 could go to. d7 is covered by your king, e6 and g6 by your pawn on f5, and h7 holds Black's own pawn. A piece with nowhere to go is trapped.",
        fen: "5n2/5P1p/1k1K4/5P2/2p5/8/7P/8 w - - 0 49",
        squares: ["d7", "e6", "g6"],
      },
      {
        text: "Your move. The knight can't run, so walk over and take it.",
        fen: "5n2/5P1p/1k1K4/5P2/2p5/8/7P/8 w - - 0 49",
        moves: ["d6e7", "c4c3", "e7f8"],
        done: "A trapped piece is a free piece. Black's pawn was far too slow to matter.",
      },
      {
        text: "You're Black. White's bishop on h4 has one open road, the diagonal through g5. Close it with a pawn that also attacks the bishop.",
        fen: "8/7p/6pk/8/2b1p2B/4P1PP/5PK1/8 b - - 1 39",
        moves: ["g6g5", "g3g4", "g5h4"],
        done: "The bishop's only other square, g3, was blocked by White's own pawn.",
      },
    ],
  },
  {
    id: "opposition",
    title: "King and pawn: the opposition",
    level: "Beginner",
    summary: "With only kings and a pawn left, the kings fight for the squares in front of the pawn. The side that doesn't have to move wins that fight.",
    theme: "pawnEndgame",
    range: [700, 1400],
    steps: [
      {
        text: "The kings stand face to face with one square between them. This is called the opposition, and whoever has to move must give way. Here White is to move, so Black's king holds the line and it's a draw. With Black to move, White would win.",
        fen: "8/4k3/8/4K3/4P3/8/8/8 w - - 0 1",
        side: "white",
        squares: ["e6"],
      },
      {
        text: "Your move. King first, pawn later: bring your king up in front of the pawn.",
        fen: "8/8/4k3/8/8/4K3/4P3/8 w - - 0 1",
        moves: ["e3e4"],
        also: ["e3d4", "e3f4"],
        done: "With its king in front, the pawn gets through. Pushing the pawn first lets Black's king block it.",
      },
      {
        text: "You're Black and want a draw. White's king is on f4. Take the opposition: stand right in front of it, one square away.",
        fen: "8/8/4k3/8/4PK2/8/8/8 b - - 0 1",
        moves: ["e6f6"],
        done: "Now White's king has to give way. Every other move here loses.",
      },
      {
        text: "You're Black again. Which square takes the opposition against the king on d2?",
        fen: "8/8/8/8/2k5/8/2PK4/8 b - - 0 1",
        moves: ["c4d4"],
        done: "Kd4 keeps White's king out. Any other move lets it in front of the pawn.",
      },
    ],
  },
  {
    id: "deflection",
    title: "Deflection: chase the guard away",
    level: "Improver",
    summary: "If one piece guards something important, give it a job it can't refuse, like answering a check. What it guarded falls.",
    theme: "deflection",
    range: [800, 1500],
    steps: [
      {
        text: "Black's rook on d3 is attacked by your king and guarded only by Black's king on e2. A check along the second rank will drive that guard away.",
        fen: "8/8/8/8/7R/3rp3/2K1k3/8 w - - 0 78",
        arrows: [["h4", "h2"]],
        squares: ["d3"],
      },
      {
        text: "Your move. Check, then take.",
        fen: "8/8/8/8/7R/3rp3/2K1k3/8 w - - 0 78",
        moves: ["h4h2", "e2f3", "c2d3"],
        done: "The king had to leave the second rank, and the rook on d3 was left alone.",
      },
      {
        text: "You're Black. White's king on d1 guards c1, the square your pawn needs. Push the pawn with check to chase the king away.",
        fen: "8/8/8/8/6R1/2p5/1k6/3K4 b - - 1 59",
        moves: ["c3c2", "d1e2", "c2c1q"],
        done: "The king had to step aside, and the pawn became a queen.",
      },
    ],
  },
  {
    id: "attraction",
    title: "Attraction: lure the king",
    level: "Improver",
    summary: "A sacrifice can drag the enemy king onto a bad square, where your next move hits it with check or mate.",
    theme: "attraction",
    range: [800, 1500],
    steps: [
      {
        text: "Black's rook on g8 guards e8, the square your pawn needs. If that rook is gone and the black king stands on g8 instead, a new queen on e8 gives mate.",
        fen: "6rk/4P1R1/1p4K1/7p/r4P2/8/8/8 w - - 1 45",
        arrows: [["g7", "g8"], ["e7", "e8"]],
      },
      {
        text: "Your move. Mate in two.",
        fen: "6rk/4P1R1/1p4K1/7p/r4P2/8/8/8 w - - 1 45",
        moves: ["g7g8", "h8g8", "e7e8q"],
        done: "The rook sacrifice pulled the king onto g8, right where the new queen could mate it.",
      },
      {
        text: "Your move. Your own rook stands in front of your g-pawn. Move it with check so the king is pulled onto the back rank.",
        fen: "6R1/kp4P1/8/3r4/8/p6P/6K1/8 w - - 0 45",
        moves: ["g8a8", "a7a8", "g7g8q"],
        done: "The new queen arrives with check, and Black's rook on d5 is lost next.",
      },
      {
        text: "You're Black. Your rook on c1 is in the way of your own pawn. Trade it for the bishop with check, and the pawn queens with check right after.",
        fen: "8/8/8/3k4/8/5R2/2p5/2r1BK2 b - - 0 75",
        moves: ["c1e1", "f1e1", "c2c1q"],
        done: "The king had to take on e1, right in line with the new queen.",
      },
    ],
  },
  {
    id: "double-check",
    title: "Double check",
    level: "Improver",
    summary: "When two pieces give check at once, the king can't block or capture both. It has to move, and often it can't.",
    theme: "doubleCheck",
    range: [900, 1700],
    steps: [
      {
        text: "Your knight on e4 stands between your rook and the black king. If the knight moves away with a check of its own, the king is attacked twice. A double check can't be blocked, and one capture can't stop both checks, so the king has to move.",
        fen: "3qkb2/3p1p2/8/8/4N3/8/5PPP/4R1K1 w - - 0 1",
        arrows: [["e1", "e8"]],
      },
      {
        text: "Your move. Mate in one with a double check.",
        fen: "3qkb2/3p1p2/8/8/4N3/8/5PPP/4R1K1 w - - 0 1",
        moves: ["e4d6"],
        also: ["e4f6"],
        done: "Checkmate. The king had no square, and even the queen couldn't help.",
      },
      {
        text: "You're Black. Your rook on g4 and your pawn on g3 line up against White's king. Mate in two.",
        fen: "8/8/4p3/1Q6/6r1/2P2kp1/1P3P2/6K1 b - - 0 42",
        moves: ["g3f2", "g1f1", "g4g1"],
        done: "The pawn took on f2 with a double check, then the rook mated on g1.",
      },
    ],
  },
  {
    id: "smothered",
    title: "Smothered mate",
    level: "Improver",
    summary: "A king surrounded by its own pieces can be mated by a single knight.",
    theme: "smotheredMate",
    range: [800, 1600],
    steps: [
      {
        text: "Black's king on h8 is boxed in by its own rook and pawns. It has nowhere to run, so one knight check is enough.",
        fen: "2q3rk/pp4pp/7N/3P4/8/P6P/6PK/8 w - - 0 39",
        arrows: [["h6", "f7"]],
        squares: ["g8", "g7", "h7"],
      },
      {
        text: "Your move. Mate in one.",
        fen: "2q3rk/pp4pp/7N/3P4/8/P6P/6PK/8 w - - 0 39",
        moves: ["h6f7"],
        done: "Smothered mate: the king's own pieces did the trapping.",
      },
      {
        text: "Your move. Mate in two. Here g8 is empty, so Nf7+ right away lets the king out. Give up your queen with check on g8: only the rook can take it, and then the rook blocks its own king.",
        fen: "1n3r1k/6pp/7N/8/3q4/8/Q4RPP/1q3BK1 w - - 2 33",
        moves: ["a2g8", "f8g8", "h6f7"],
        done: "This queen sacrifice followed by the knight mate is the classic smothered mate.",
      },
      {
        text: "You're Black. White's king on h1 is walled in by its own rook and pawns.",
        fen: "6k1/5r1p/6p1/8/8/3Q1P1n/6PP/6RK b - - 0 37",
        moves: ["h3f2"],
        done: "Smothered mate with Black's knight.",
      },
    ],
  },
];

const DONE_KEY = "rookery.lessonsDone";
export function lessonsDone(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || "[]")); } catch { return new Set(); }
}
export function markLessonDone(id: string) {
  localStorage.setItem(DONE_KEY, JSON.stringify([...new Set([...lessonsDone(), id])]));
}
