// Board look: piece set, square colours and an optional uploaded pack, stored per device.
// Uploaded images stay in this browser (IndexedDB). They are never sent to the server.
import { useSyncExternalStore } from "react";

export const PIECE_SETS = [
  { id: "rookery", name: "Rookery", note: "Flat and modern, drawn for this site" },
  { id: "rookery3d", name: "Rookery 3D", note: "Rounded, lit Merida shapes" },
  { id: "merida", name: "Merida", note: "Classic tournament shapes" },
  { id: "cburnett", name: "Burnett", note: "Clean and flat" },
  { id: "chessnut", name: "Chessnut", note: "Rounded and modern" },
  { id: "mpchess", name: "MP Chess", note: "Bold outlines" },
] as const;

export const BOARD_THEMES = [
  { id: "green", name: "Green", light: "#ebecd0", dark: "#779556" },
  { id: "slate", name: "Slate", light: "#dde2e6", dark: "#7d93a8" },
  { id: "walnut", name: "Walnut", light: "#f0d9b5", dark: "#b58863" },
  { id: "ocean", name: "Ocean", light: "#dee3e6", dark: "#4b7399" },
  { id: "plum", name: "Plum", light: "#efe6f0", dark: "#8c6a8e" },
] as const;

export type PieceSet = (typeof PIECE_SETS)[number]["id"] | "custom";
export type BoardTheme = (typeof BOARD_THEMES)[number]["id"] | "custom";

/** An uploaded pack. Piece keys are wK, wQ, … bP; values are data URLs. */
export interface CustomPack {
  pieces: Partial<Record<PieceKey, string>>;
  boardImage?: string;
  light?: string;
  dark?: string;
}
export const PIECE_KEYS = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"] as const;
export type PieceKey = (typeof PIECE_KEYS)[number];
const ROLE: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };

const KEY_P = "rookery.pieces";
const KEY_B = "rookery.board";
const KEY_UI = "rookery.ui";
export const UI_STYLES = [
  { id: "solid", name: "Solid" },
  { id: "glass", name: "Glass" },
] as const;
export type UiStyle = (typeof UI_STYLES)[number]["id"];
export const getUi = (): UiStyle => (localStorage.getItem(KEY_UI) === "glass" ? "glass" : "solid");
export function setUi(id: UiStyle) { localStorage.setItem(KEY_UI, id); applyTheme(); notify(); }
const listeners = new Set<() => void>();
let pack: CustomPack = { pieces: {} };
const notify = () => listeners.forEach((l) => l());

export const hasCustomPieces = () => PIECE_KEYS.every((k) => pack.pieces[k]);
export const hasCustomBoard = () => !!(pack.boardImage || (pack.light && pack.dark));
export const getPack = () => pack;

export function getPieces(): PieceSet {
  const v = localStorage.getItem(KEY_P);
  if (v === "custom") return "custom";
  return (PIECE_SETS.find((s) => s.id === v)?.id ?? "rookery") as PieceSet;
}
export function getBoard(): BoardTheme {
  const v = localStorage.getItem(KEY_B);
  if (v === "custom") return "custom";
  return (BOARD_THEMES.find((s) => s.id === v)?.id ?? "green") as BoardTheme;
}

export function applyTheme() {
  const root = document.documentElement;
  root.dataset.ui = getUi();
  // Fall back to the built-in look until the uploaded pack has loaded (or if it is incomplete).
  const pieces = getPieces();
  root.dataset.pieces = pieces === "custom" && !hasCustomPieces() ? "rookery" : pieces;
  const board = getBoard();
  const useCustomBoard = board === "custom" && hasCustomBoard();
  root.dataset.board = useCustomBoard ? "custom" : board === "custom" ? "green" : board;
  const theme = BOARD_THEMES.find((t) => t.id === root.dataset.board);
  root.style.setProperty("--sq-light", useCustomBoard ? pack.light || "#ebecd0" : theme!.light);
  root.style.setProperty("--sq-dark", useCustomBoard ? pack.dark || "#779556" : theme!.dark);

  let style = document.getElementById("custom-pack") as HTMLStyleElement | null;
  if (!style) { style = document.createElement("style"); style.id = "custom-pack"; document.head.appendChild(style); }
  const rules = PIECE_KEYS.filter((k) => pack.pieces[k]).map((k) =>
    `[data-pieces="custom"] .cg-wrap piece.${ROLE[k[1]]}.${k[0] === "w" ? "white" : "black"} { background-image: url("${pack.pieces[k]}"); }`);
  if (pack.boardImage) rules.push(`[data-board="custom"] .board cg-board { background: url("${pack.boardImage}") center / 100% 100% no-repeat; }`);
  style.textContent = rules.join("\n");
}

export function setPieces(id: PieceSet) { localStorage.setItem(KEY_P, id); applyTheme(); notify(); }
export function setBoard(id: BoardTheme) { localStorage.setItem(KEY_B, id); applyTheme(); notify(); }

// ---------- Storage of the uploaded pack (IndexedDB: room for larger PNGs than localStorage) ----------
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("rookery", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = fn(d.transaction("kv", mode).objectStore("kv"));
    req.onsuccess = () => res(req.result as T);
    req.onerror = () => rej(req.error);
  });
}

export async function loadPack() {
  try {
    const saved = await idb<CustomPack | undefined>("readonly", (s) => s.get("pack"));
    if (saved) { pack = { ...saved, pieces: saved.pieces ?? {} }; applyTheme(); notify(); }
  } catch { /* private mode or no IndexedDB: uploads just aren't available */ }
}

export async function savePack(next: CustomPack) {
  pack = next;
  await idb("readwrite", (s) => s.put(next, "pack"));
  applyTheme(); notify();
}

export async function clearPack() {
  pack = { pieces: {} };
  await idb("readwrite", (s) => s.delete("pack"));
  if (getPieces() === "custom") localStorage.setItem(KEY_P, "rookery");
  if (getBoard() === "custom") localStorage.setItem(KEY_B, "green");
  applyTheme(); notify();
}

/** Work out which piece a file is from its name: wK.svg, white-king.png, bn.webp, king_black.svg … */
export function pieceKeyFromName(name: string): PieceKey | null {
  const n = name.toLowerCase().replace(/\.[a-z0-9]+$/, "");
  const short = n.match(/^([wb])([kqrbnp])$/);
  if (short) return (short[1] + short[2].toUpperCase()) as PieceKey;
  const color = /(^|[^a-z])(white|w)([^a-z]|$)|white/.test(n) ? "w" : /(^|[^a-z])(black|b)([^a-z]|$)|black/.test(n) ? "b" : null;
  const role = /king/.test(n) ? "K" : /queen/.test(n) ? "Q" : /rook|castle/.test(n) ? "R" : /bishop/.test(n) ? "B" : /knight|horse/.test(n) ? "N" : /pawn/.test(n) ? "P" : null;
  return color && role ? ((color + role) as PieceKey) : null;
}

export function useTheme() {
  const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
  const pieces = useSyncExternalStore(subscribe, getPieces);
  const board = useSyncExternalStore(subscribe, getBoard);
  // Re-render when the pack changes too (the object identity changes on every save).
  const current = useSyncExternalStore(subscribe, getPack);
  const ui = useSyncExternalStore(subscribe, getUi);
  return { pieces, board, pack: current, ui };
}
