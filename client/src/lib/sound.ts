// Real recordings of wooden pieces on a board (all CC0, see client/src/assets/sounds/CREDITS.md).
// Files are decoded once into AudioBuffers and played through the Web Audio API, which keeps the
// latency low. WAV is used on purpose: Safari/WebKit (and so the iOS app) can't reliably decode Ogg.
const files = import.meta.glob("../assets/sounds/*.wav", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

type Name = "move" | "capture" | "castle" | "check" | "promote" | "start" | "end" | "correct" | "wrong" | "lowtime";

const urls: Record<string, string[]> = {};
for (const [path, url] of Object.entries(files)) {
  const name = path.split("/").pop()!.replace(/_\d+\.wav$/, "");
  (urls[name] ||= []).push(url);
}

let ctx: AudioContext | null = null;
const buffers: Partial<Record<Name, AudioBuffer[]>> = {};
const lastPick: Partial<Record<Name, number>> = {};
let loading: Promise<void> | null = null;
const enabled = () => localStorage.getItem("rookery.sound") !== "off";

function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function load() {
  if (loading) return loading;
  const c = ac();
  loading = Promise.all(
    Object.entries(urls).map(async ([name, list]) => {
      const decoded = await Promise.all(list.sort().map(async (u) => {
        try { return await c.decodeAudioData(await (await fetch(u)).arrayBuffer()); } catch { return null; }
      }));
      buffers[name as Name] = decoded.filter((b): b is AudioBuffer => !!b);
    }),
  ).then(() => undefined);
  return loading;
}

// Browsers only allow audio after a user gesture: unlock and preload on the first ones.
// WebKit (iOS) counts touchend/click as activation, not always pointerdown, so listen to all
// and only stop once the context is really running.
if (typeof window !== "undefined") {
  const events = ["pointerdown", "touchend", "click", "keydown"];
  const unlock = () => {
    ac(); // resumes a suspended context
    void load();
    if (ctx?.state === "running") for (const e of events) window.removeEventListener(e, unlock, true);
  };
  for (const e of events) window.addEventListener(e, unlock, true);
}

const VOLUME: Record<Name, number> = { move: 0.85, capture: 0.9, castle: 0.85, check: 0.9, promote: 0.85, start: 0.7, end: 0.8, correct: 0.75, wrong: 0.75, lowtime: 0.6 };

function play(name: Name) {
  if (!enabled()) return;
  const list = buffers[name];
  if (!list?.length) { void load(); return; } // not decoded yet: stay silent rather than late
  const c = ac();
  // Pick a variation, never the same one twice in a row.
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastPick[name]) i = (i + 1) % list.length;
  lastPick[name] = i;
  const src = c.createBufferSource();
  src.buffer = list[i];
  // Tiny pitch and level jitter so repeated moves don't sound machine-made.
  src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.03;
  const g = c.createGain();
  g.gain.value = VOLUME[name] * 10 ** (((Math.random() * 2 - 1) * 1.5) / 20);
  src.connect(g).connect(c.destination);
  src.start();
}

export const sound = {
  move: () => play("move"),
  capture: () => play("capture"),
  castle: () => play("castle"),
  check: () => play("check"),
  promote: () => play("promote"),
  start: () => play("start"),
  end: () => play("end"),
  correct: () => play("correct"),
  wrong: () => play("wrong"),
  lowTime: () => play("lowtime"),
};

export function playMoveSound(san: string) {
  // Checkmate plays the plain move/capture sound: the game-end sound follows it.
  if (san.includes("+")) sound.check();
  else if (san.includes("=")) sound.promote();
  else if (san.startsWith("O-O")) sound.castle();
  else if (san.includes("x")) sound.capture();
  else sound.move();
}
