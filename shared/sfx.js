// Синтезированные звуки (WebAudio, без файлов). Звук включается после первого касания.
const KEY = 'agames.sound.v1';
let ctx = null, master = null;
let muted = (() => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } })();
let noiseBuf = null;
const listeners = new Set();

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export const output = () => (audio(), master);

export const sound = {
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    try { localStorage.setItem(KEY, muted ? 'off' : 'on'); } catch {}
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
    listeners.forEach(f => f(muted));
    return muted;
  },
  onChange(fn) { listeners.add(fn); },
};

// Разблокировка аудио на iOS/Android — первым жестом.
['pointerdown', 'keydown'].forEach(t =>
  addEventListener(t, () => audio(), { once: true, capture: true, passive: true }));

export function noiseBuffer() {
  const c = audio();
  if (!noiseBuf && c) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Короткий щелчок отфильтрованного шума. */
export function click({ freq = 2500, q = 4, dur = 0.03, gain = 0.4, when = 0 } = {}) {
  const c = audio(); if (!c || muted) return;
  const t = c.currentTime + when;
  const src = c.createBufferSource(); src.buffer = noiseBuffer();
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}

export function tone(freq, dur, { type = 'sine', gain = 0.15, when = 0 } = {}) {
  const c = audio(); if (!c || muted) return;
  const t = c.currentTime + when;
  const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

/** Стук фишки о фишку. */
export function chip() {
  click({ freq: 3400, q: 7, dur: 0.05, gain: 0.55 });
  click({ freq: 2300, q: 5, dur: 0.04, gain: 0.3, when: 0.03 });
}

export function win(big = false) {
  const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
  notes.forEach((f, i) => {
    tone(f, 0.5, { type: 'triangle', gain: 0.12, when: i * 0.09 });
    tone(f * 2, 0.3, { type: 'sine', gain: 0.04, when: i * 0.09 });
  });
}

export function lose() {
  tone(220, 0.35, { type: 'triangle', gain: 0.08 });
  tone(196, 0.45, { type: 'triangle', gain: 0.07, when: 0.12 });
}

export const haptic = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };
