// Sounds are synthesized with the Web Audio API – no sample files, no licensing questions.
let ctx: AudioContext | null = null;
const enabled = () => localStorage.getItem("rookery.sound") !== "off";

function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A short wooden "tock": filtered noise burst plus a low body tone. */
function knock(freq: number, gain: number, length = 0.07) {
  const c = ac();
  const t = c.currentTime;
  const noise = c.createBuffer(1, Math.floor(c.sampleRate * length), c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  const src = c.createBufferSource();
  src.buffer = noise;
  const bp = c.createBiquadFilter();
  bp.type = "bandpass"; bp.frequency.value = freq * 4; bp.Q.value = 1.2;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(bp).connect(g).connect(c.destination);
  src.start(t);

  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + length);
  const og = c.createGain();
  og.gain.setValueAtTime(gain * 0.6, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + length * 1.5);
  osc.connect(og).connect(c.destination);
  osc.start(t); osc.stop(t + length * 1.6);
}

function tone(freqs: number[], step = 0.09, gain = 0.12) {
  const c = ac();
  freqs.forEach((f, i) => {
    const t = c.currentTime + i * step;
    const o = c.createOscillator();
    o.type = "triangle"; o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + step * 1.8);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + step * 2);
  });
}

export const sound = {
  move: () => enabled() && knock(180, 0.5),
  capture: () => enabled() && (knock(140, 0.7, 0.09), setTimeout(() => knock(220, 0.35, 0.05), 45)),
  check: () => enabled() && (knock(200, 0.5), tone([880], 0.06, 0.05)),
  start: () => enabled() && tone([523, 659], 0.1),
  end: () => enabled() && tone([659, 523, 392], 0.12),
  correct: () => enabled() && tone([660, 990], 0.07, 0.08),
  wrong: () => enabled() && tone([300, 220], 0.1, 0.1),
  lowTime: () => enabled() && tone([1200], 0.05, 0.04),
};

export function playMoveSound(san: string) {
  if (san.includes("+") || san.includes("#")) sound.check();
  else if (san.includes("x")) sound.capture();
  else sound.move();
}
