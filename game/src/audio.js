// Tiny WebAudio synth: every sound is generated, no audio files are loaded.
// The context is created lazily on the first user gesture so browsers allow it.
let ctx = null;
let master = null;

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.32;
  master.connect(ctx.destination);
}

function tone({ type = 'sine', from = 440, to = null, seconds = 0.15, gain = 0.5, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + seconds);
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + seconds + 0.02);
}

function noiseBurst({ seconds = 0.08, gain = 0.4, filterFreq = 900, delay = 0 }) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const env = ctx.createGain();
  env.gain.value = gain;
  src.connect(filter).connect(env).connect(master);
  src.start(t0);
}

export const sfx = {
  chop() {
    noiseBurst({ seconds: 0.07, gain: 0.55, filterFreq: 700 });
    tone({ type: 'triangle', from: 150, to: 70, seconds: 0.08, gain: 0.4 });
  },
  mine() {
    noiseBurst({ seconds: 0.05, gain: 0.35, filterFreq: 2400 });
    tone({ type: 'square', from: 620, to: 310, seconds: 0.06, gain: 0.16 });
  },
  pick() {
    tone({ type: 'sine', from: 520, to: 880, seconds: 0.12, gain: 0.35 });
  },
  build() {
    tone({ type: 'triangle', from: 190, to: 120, seconds: 0.1, gain: 0.5 });
    tone({ type: 'triangle', from: 260, to: 180, seconds: 0.1, gain: 0.4, delay: 0.07 });
  },
  deny() {
    tone({ type: 'sawtooth', from: 160, to: 110, seconds: 0.16, gain: 0.25 });
  },
  eat() {
    tone({ type: 'sine', from: 300, to: 430, seconds: 0.09, gain: 0.3 });
    tone({ type: 'sine', from: 340, to: 480, seconds: 0.09, gain: 0.3, delay: 0.1 });
  },
  hurt() {
    tone({ type: 'sawtooth', from: 220, to: 90, seconds: 0.18, gain: 0.35 });
  },
  wolfDie() {
    tone({ type: 'sawtooth', from: 320, to: 60, seconds: 0.3, gain: 0.28 });
  },
  growl() {
    tone({ type: 'sawtooth', from: 85, to: 55, seconds: 0.5, gain: 0.22 });
    tone({ type: 'sawtooth', from: 92, to: 60, seconds: 0.5, gain: 0.16, delay: 0.04 });
  },
  nightSting() {
    tone({ type: 'sine', from: 196, to: 98, seconds: 0.7, gain: 0.3 });
    tone({ type: 'sine', from: 147, to: 73, seconds: 0.8, gain: 0.24, delay: 0.12 });
  },
  dawnSting() {
    tone({ type: 'sine', from: 392, to: 587, seconds: 0.35, gain: 0.22 });
    tone({ type: 'sine', from: 523, to: 784, seconds: 0.4, gain: 0.18, delay: 0.14 });
  },
  gameOver() {
    tone({ type: 'triangle', from: 262, to: 131, seconds: 0.9, gain: 0.3 });
  },
};
