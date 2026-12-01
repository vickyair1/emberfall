// Synthesised sound, no audio files: every effect is built live with WebAudio.
// Created lazily on the first user gesture (browsers block audio before one).
export function createSoundBank() {
  let context = null;
  let master = null;
  let noiseBuffer = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.35;
      master.connect(context.destination);
      const length = Math.floor(context.sampleRate * 0.5);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || muted) return;
    const now = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, slideTo) {
    if (!ensure() || muted) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
    const gain = context.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(now);
    source.stop(now + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    chop() { noise(0.09, 0.5, 900, 300); tone(140, 0.08, 'triangle', 0.25, 70); },
    clink() { tone(1250, 0.07, 'square', 0.12, 900); tone(1900, 0.05, 'square', 0.07, 1400); },
    pickup() { tone(660, 0.09, 'sine', 0.25, 990); },
    eat() { tone(300, 0.12, 'sine', 0.3, 180); noise(0.08, 0.2, 1200, 500); },
    hurt() { tone(220, 0.18, 'sawtooth', 0.3, 90); },
    swing() { noise(0.12, 0.25, 2400, 500); },
    wolfDie() { tone(300, 0.3, 'sawtooth', 0.25, 60); noise(0.2, 0.2, 800, 200); },
    growl() { tone(85, 0.5, 'sawtooth', 0.2, 60); },
    howl() { tone(620, 0.9, 'sine', 0.14, 880); tone(930, 0.7, 'sine', 0.06, 1100); },
    build() { noise(0.15, 0.4, 700, 250); tone(180, 0.12, 'triangle', 0.3, 90); },
    fire() { noise(0.4, 0.12, 500, 300); },
    click() { tone(520, 0.05, 'sine', 0.2, 700); },
    daybreak() { tone(392, 0.25, 'sine', 0.2); tone(523, 0.35, 'sine', 0.2); tone(659, 0.45, 'sine', 0.18); },
    gameover() { tone(330, 0.4, 'triangle', 0.25, 220); tone(262, 0.5, 'triangle', 0.25, 165); tone(196, 0.9, 'triangle', 0.25, 98); },
  };
}
