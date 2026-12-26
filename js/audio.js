// Sound, made as it plays: a few oscillators and some noise, no files.

let ctx = null, master = null, muted = false;

export function wake() {
  if (!ctx) {
    const A = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!A) return;
    ctx = new A();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    const squash = ctx.createDynamicsCompressor();
    master.connect(squash); squash.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone({ type = 'square', from = 440, to = from, at = 0, length = 0.08, volume = 0.2, attack = 0.004 }) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(volume, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + length);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + length + 0.02);
}

function noise({ at = 0, length = 0.1, volume = 0.2, from = 2000, to = 400, q = 0.8 }) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + at;
  const n = Math.ceil(ctx.sampleRate * length);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.0008, t + length);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t); s.stop(t + length);
}

// A pentatonic scale, so that a streak climbs and never clashes.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const note = (base, step) => base * 2 ** (SCALE[Math.min(step, SCALE.length - 1)] / 12);

export const sound = {
  move() { tone({ type: 'square', from: 1320, length: 0.025, volume: 0.05 }); },
  wall() { tone({ type: 'square', from: 180, length: 0.04, volume: 0.06 }); },
  usage(width) { tone({ type: 'triangle', from: 300 + 60 * width, to: 900 + 30 * width, length: 0.07, volume: 0.14 }); noise({ length: 0.03, volume: 0.05, from: 5000, to: 3000 }); },
  refuse() { tone({ type: 'sawtooth', from: 160, to: 120, length: 0.12, volume: 0.1 }); },
  soft() { tone({ type: 'sine', from: 900, length: 0.015, volume: 0.03 }); },
  land(width) {
    tone({ type: 'sine', from: 140 - width * 2, to: 55, length: 0.14, volume: 0.32 });
    noise({ length: 0.06, volume: 0.18, from: 1800, to: 300 });
  },
  slam(height) {
    tone({ type: 'sine', from: 220, to: 40, length: 0.22, volume: 0.42 });
    noise({ length: 0.12, volume: 0.3, from: 3000, to: 200, q: 0.5 });
    tone({ type: 'square', from: 90 + height * 8, length: 0.05, volume: 0.08 });
  },
  overlay() {
    tone({ type: 'sine', from: 660, to: 330, length: 0.25, volume: 0.12 });
    tone({ type: 'sine', from: 990, to: 495, length: 0.25, volume: 0.07, at: 0.02 });
  },
  write(streak) {
    // a line printer, then a chord that rises with the block
    for (let i = 0; i < 6; i++) noise({ at: i * 0.028, length: 0.02, volume: 0.12, from: 4000, to: 2500, q: 3 });
    const base = 262;
    [0, 2, 4].forEach((s, i) => tone({ type: 'triangle', from: note(base, s + Math.min(streak, 6)), at: 0.12 + i * 0.05, length: 0.35, volume: 0.13 }));
  },
  abend() {
    tone({ type: 'sawtooth', from: 220, to: 55, length: 0.7, volume: 0.25 });
    tone({ type: 'square', from: 233, to: 58, length: 0.7, volume: 0.12 });
    for (let i = 0; i < 4; i++) tone({ type: 'square', from: 880, at: 0.08 + i * 0.14, length: 0.06, volume: 0.08 });
  },
  danger() { tone({ type: 'square', from: 1046, length: 0.05, volume: 0.05 }); },
  level() {
    [0, 2, 4, 5, 7].forEach((s, i) => tone({ type: 'square', from: note(392, s), at: i * 0.07, length: 0.18, volume: 0.09 }));
    tone({ type: 'triangle', from: note(196, 0), at: 0.35, length: 0.6, volume: 0.15 });
  },
  over() {
    [7, 4, 2, 0].forEach((s, i) => tone({ type: 'triangle', from: note(196, s), at: i * 0.22, length: 0.4, volume: 0.16 }));
    noise({ at: 0.9, length: 0.8, volume: 0.15, from: 800, to: 80 });
  },
  start() { tone({ type: 'square', from: 523, length: 0.08, volume: 0.1 }); tone({ type: 'square', from: 784, at: 0.08, length: 0.14, volume: 0.1 }); },
};
