// Board look: piece set and square colours, stored per device.
import { useSyncExternalStore } from "react";

export const PIECE_SETS = [
  { id: "rookery", name: "Rookery", note: "Rounded 3D look, made for this site" },
  { id: "merida", name: "Merida", note: "Classic tournament shapes" },
  { id: "cburnett", name: "Burnett", note: "Clean and flat" },
  { id: "chessnut", name: "Chessnut", note: "Rounded and modern" },
  { id: "mpchess", name: "MP Chess", note: "Bold outlines" },
] as const;

export const BOARD_THEMES = [
  { id: "slate", name: "Slate", light: "#dde2e6", dark: "#7d93a8" },
  { id: "green", name: "Green", light: "#ebecd0", dark: "#779556" },
  { id: "walnut", name: "Walnut", light: "#f0d9b5", dark: "#b58863" },
  { id: "ocean", name: "Ocean", light: "#dee3e6", dark: "#4b7399" },
  { id: "plum", name: "Plum", light: "#efe6f0", dark: "#8c6a8e" },
] as const;

export type PieceSet = (typeof PIECE_SETS)[number]["id"];
export type BoardTheme = (typeof BOARD_THEMES)[number]["id"];

const KEY_P = "rookery.pieces";
const KEY_B = "rookery.board";
const listeners = new Set<() => void>();

export function getPieces(): PieceSet {
  const v = localStorage.getItem(KEY_P);
  return (PIECE_SETS.find((s) => s.id === v)?.id ?? "rookery") as PieceSet;
}
export function getBoard(): BoardTheme {
  const v = localStorage.getItem(KEY_B);
  return (BOARD_THEMES.find((s) => s.id === v)?.id ?? "green") as BoardTheme;
}

export function applyTheme() {
  const root = document.documentElement;
  root.dataset.pieces = getPieces();
  const b = BOARD_THEMES.find((t) => t.id === getBoard())!;
  root.style.setProperty("--sq-light", b.light);
  root.style.setProperty("--sq-dark", b.dark);
}

export function setPieces(id: PieceSet) { localStorage.setItem(KEY_P, id); applyTheme(); listeners.forEach((l) => l()); }
export function setBoard(id: BoardTheme) { localStorage.setItem(KEY_B, id); applyTheme(); listeners.forEach((l) => l()); }

export function useTheme() {
  const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
  const pieces = useSyncExternalStore(subscribe, getPieces);
  const board = useSyncExternalStore(subscribe, getBoard);
  return { pieces, board };
}
