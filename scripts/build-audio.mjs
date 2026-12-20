import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// 44.1 kHz mempertahankan kilau baja, percikan listrik, dan transien benturan hingga 20 kHz.
const sampleRate = 44100;
const outDir = resolve('public/audio');

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff * 2 - 1;
  };
}

function clamp(value, min = -1, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function envAD(t, attack, decay) {
  if (t < 0) return 0;
  if (t < attack) return t / Math.max(0.0001, attack);
  return Math.exp(-(t - attack) / Math.max(0.0001, decay));
}

function makeBuffer(seconds, fn) {
  const len = Math.floor(sampleRate * seconds);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = fn(i / sampleRate, i, len);
  return out;
}

function biquadBandpass(samples, freqHz, q = 1.6) {
  const w0 = (2 * Math.PI * freqHz) / sampleRate;
  const alpha = Math.sin(w0) / (2 * q);
  const cos = Math.cos(w0);
  const b0 = alpha / (1 + alpha);
  const b2 = -alpha / (1 + alpha);
  const a1 = (-2 * cos) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  const out = new Float32Array(samples.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i];
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0;
    out[i] = y0;
  }
  return out;
}

function onePoleLowpass(samples, cutoffHz) {
  const out = new Float32Array(samples.length);
  let y = 0;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const a = dt / (rc + dt);
  for (let i = 0; i < samples.length; i++) {
    y += a * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

function onePoleHighpass(samples, cutoffHz) {
  const out = new Float32Array(samples.length);
  let y = 0, prev = 0;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const dt = 1 / sampleRate;
  const a = rc / (rc + dt);
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    y = a * (y + x - prev);
    prev = x;
    out[i] = y;
  }
  return out;
}

// Pantulan dini tipis untuk memberi kesan mangkuk arena baja yang nyata.
function addArenaReflections(samples, wet = 0.24) {
  const taps = [
    [0.011, 0.55],
    [0.023, 0.36],
    [0.039, 0.22],
    [0.062, 0.12],
  ];
  const out = new Float32Array(samples);
  for (const [delaySec, gain] of taps) {
    const d = Math.floor(delaySec * sampleRate);
    for (let i = d; i < out.length; i++) out[i] += samples[i - d] * gain * wet;
  }
  return out;
}

function smoothFade(samples) {
  const inLen = Math.min(samples.length, Math.floor(sampleRate * 0.002));
  const outLen = Math.min(samples.length, Math.floor(sampleRate * 0.022));
  for (let i = 0; i < inLen; i++) samples[i] *= i / inLen;
  for (let i = 0; i < outLen; i++) samples[samples.length - 1 - i] *= i / outLen;
}

function finalize(samples, ceiling = 0.9, drive = 1.0, room = 0) {
  const processed = room > 0 ? addArenaReflections(samples, room) : samples;
  if (drive !== 1) {
    const norm = Math.tanh(drive);
    for (let i = 0; i < processed.length; i++) processed[i] = Math.tanh(processed[i] * drive) / norm;
  }
  smoothFade(processed);
  let peak = 0;
  for (let i = 0; i < processed.length; i++) peak = Math.max(peak, Math.abs(processed[i]));
  if (peak > 0.0001) {
    const scale = ceiling / peak;
    for (let i = 0; i < processed.length; i++) processed[i] = clamp(processed[i] * scale);
  }
  return processed;
}

function wavBytes(samples) {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.round(clamp(samples[i]) * 32767), 44 + i * 2);
  }
  return buf;
}

// Benturan baja Crush Gear 5-lapisan: snap transien, sub-bass punch, resonansi pelat baja inharmonik,
// gesekan gerigi + percikan listrik, dan pantulan tipis arena.
function buildClash({ seed, baseFreq, subStart, subEnd, seconds, heavy = false }) {
  const noise = rng(seed);
  const modes = heavy
    ? [1.0, 1.49, 2.07, 2.86, 3.63, 4.41, 5.74, 7.12]
    : [1.0, 1.58, 2.13, 2.91, 3.67, 4.49, 5.82];

  const rawNoise = makeBuffer(seconds, () => noise());
  const snap = biquadBandpass(rawNoise, heavy ? 2900 : 3800, 1.4);
  const spark = onePoleHighpass(rawNoise, heavy ? 4200 : 5200);
  const scrape = biquadBandpass(rawNoise, heavy ? 1650 : 2200, 2.3);
  const midBody = biquadBandpass(rawNoise, heavy ? 520 : 680, 1.2);

  let subPhase = 0;
  const detuneSeed = (seed % 7) * 0.014;
  const buffer = makeBuffer(seconds, (t, i) => {
    // 1. Snap instan untuk ketajaman pukulan (0–12 ms)
    const snapEnv = envAD(t, 0.0006, heavy ? 0.014 : 0.009);
    const snapLayer = snap[i] * snapEnv * (heavy ? 2.4 : 1.9);

    // 2. Sub-bass kinetik yang terasa di dada
    const subFreq = subEnd + (subStart - subEnd) * Math.exp(-t * (heavy ? 22 : 34));
    subPhase += (2 * Math.PI * subFreq) / sampleRate;
    const subLayer = Math.sin(subPhase) * envAD(t, 0.0014, heavy ? 0.145 : 0.088) * (heavy ? 1.28 : 0.96);

    // 3. Resonansi baja inharmonik (2 pelat saling bergetar / beating)
    let steel = 0;
    const fmMod = Math.sin(2 * Math.PI * (baseFreq * 1.41) * t) * Math.exp(-t * (heavy ? 16 : 24)) * (heavy ? 3.8 : 2.6);
    for (const [k, ratio] of modes.entries()) {
      const f = baseFreq * ratio;
      const decay = (heavy ? 0.16 : 0.095) / (1 + k * 0.45);
      const env = envAD(t, 0.0008, decay);
      const beat = Math.sin(2 * Math.PI * f * t + fmMod) + 0.55 * Math.sin(2 * Math.PI * f * (1.012 + detuneSeed) * t);
      steel += beat * env * (0.145 / (1 + k * 0.34));
    }

    // 4. Gesekan gerigi berputar + percikan listrik patah-patah
    const toothRip = 0.55 + 0.45 * Math.sin(2 * Math.PI * (heavy ? 58 : 74) * t);
    const sparkGate = Math.abs(Math.sin(2 * Math.PI * 19 * t + (i % 13) * 0.3)) > 0.35 ? 1 : 0.25;
    const sparkLayer = spark[i] * envAD(t, 0.001, heavy ? 0.085 : 0.048) * sparkGate * (heavy ? 0.92 : 0.68);
    const scrapeLayer = scrape[i] * envAD(t, 0.004, heavy ? 0.12 : 0.068) * toothRip * (heavy ? 0.62 : 0.44);
    const bodyLayer = midBody[i] * envAD(t, 0.001, heavy ? 0.065 : 0.036) * 0.75;

    return snapLayer + subLayer + steel * (heavy ? 1.35 : 1.1) + sparkLayer + scrapeLayer + bodyLayer;
  });

  return finalize(buffer, heavy ? 0.95 : 0.9, heavy ? 2.15 : 1.78, heavy ? 0.28 : 0.18);
}

// Benturan dinding arena baja berongga + seretan pinggiran ring.
function buildWall({ seed, pitch }) {
  const noise = rng(seed);
  const raw = makeBuffer(0.32, () => noise());
  const scrape = biquadBandpass(raw, 1300 * pitch, 2.0);
  const clank = biquadBandpass(raw, 3400 * pitch, 1.8);
  let subPhase = 0;
  const buffer = makeBuffer(0.32, (t, i) => {
    const f = 52 + 125 * Math.exp(-t * 32);
    subPhase += (2 * Math.PI * f) / sampleRate;
    const thud = Math.sin(subPhase) * envAD(t, 0.0012, 0.075) * 0.95;
    const hollow = (
      Math.sin(2 * Math.PI * 245 * pitch * t) * 0.48 +
      Math.sin(2 * Math.PI * 412 * pitch * t) * 0.34 +
      Math.sin(2 * Math.PI * 736 * pitch * t) * 0.2
    ) * envAD(t, 0.001, 0.065);
    return thud + hollow * 0.75 + scrape[i] * envAD(t, 0.005, 0.09) * 0.78 + clank[i] * envAD(t, 0.001, 0.018) * 1.1;
  });
  return finalize(buffer, 0.86, 1.65, 0.26);
}

// Countdown pip — tajam, modern, arcade.
function buildCount() {
  return finalize(makeBuffer(0.14, t => {
    const e = envAD(t, 0.003, 0.052);
    const click = envAD(t, 0.0008, 0.007) * 0.32;
    const tone = Math.sin(2 * Math.PI * 740 * t) * 0.7 + Math.sin(2 * Math.PI * 1480 * t) * 0.22;
    return tone * e + Math.sin(2 * Math.PI * 2400 * t) * click;
  }), 0.72, 1.1);
}

// GO! — akor peluncuran tegas dengan desis angin cepat.
function buildGo() {
  const noise = rng(101);
  const air = onePoleHighpass(makeBuffer(0.5, () => noise()), 1800);
  return finalize(makeBuffer(0.5, (t, i) => {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    let chord = 0;
    for (const [k, f] of notes.entries()) {
      const start = k * 0.02;
      if (t < start) continue;
      const lt = t - start;
      const pitch = f * (1 - 0.012 * Math.exp(-lt * 20));
      const e = envAD(lt, 0.005, 0.17 + k * 0.02);
      chord += (Math.sin(2 * Math.PI * pitch * lt) * 0.65 + Math.sin(2 * Math.PI * pitch * 2 * lt) * 0.24) * e;
    }
    return chord * 0.36 + air[i] * envAD(t, 0.002, 0.065) * 0.22;
  }), 0.86, 1.32, 0.18);
}

// Klik UI kaca halus saat memilih gear/level.
function buildSelect() {
  return finalize(makeBuffer(0.085, t => {
    const e = envAD(t, 0.0015, 0.024);
    const f = 980 + 520 * Math.exp(-t * 54);
    return (Math.sin(2 * Math.PI * f * t) * 0.68 + Math.sin(2 * Math.PI * f * 2.02 * t) * 0.22) * e;
  }), 0.58, 1.05);
}

// Boost — turbin jet elektrik menanjak.
function buildBoost() {
  const noise = rng(202);
  let phase = 0, filt = 0;
  return finalize(makeBuffer(0.44, t => {
    const p = t / 0.44;
    const freq = 115 + 460 * Math.pow(p, 0.7);
    phase += (2 * Math.PI * freq) / sampleRate;
    const turbine = Math.sin(phase) * 0.52 + Math.sin(phase * 2.01) * 0.26 + Math.sin(phase * 3.03) * 0.14;
    const alpha = 0.04 + 0.28 * Math.sin(Math.min(1, p * 1.1) * Math.PI);
    filt += alpha * (noise() - filt);
    const e = Math.sin(Math.pow(p, 0.42) * Math.PI);
    return (turbine * 0.42 + filt * 1.1) * e;
  }), 0.84, 1.48, 0.12);
}

// Spin — terlempar keluar ring berputar cepat di udara.
function buildSpin() {
  const noise = rng(505);
  let phase = 0, filt = 0;
  return finalize(makeBuffer(0.58, t => {
    const p = t / 0.58;
    const wobble = Math.sin(2 * Math.PI * (8 + p * 10) * t) * 48;
    const freq = 720 * Math.pow(0.22, p) + wobble;
    phase += (2 * Math.PI * Math.max(85, freq)) / sampleRate;
    const alpha = 0.04 + 0.24 * (1 - p);
    filt += alpha * (noise() - filt);
    const e = envAD(t, 0.008, 0.26) * (1 - p * 0.14);
    return (Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.18 + filt * 0.7) * e;
  }), 0.82, 1.3, 0.16);
}

// Guard — tangkisan pedang/perisai baja nyaring saat menahan jurus.
function buildGuard() {
  const noise = rng(606);
  const raw = makeBuffer(0.38, () => noise());
  const shimmer = onePoleHighpass(raw, 4800);
  return finalize(makeBuffer(0.38, (t, i) => {
    const ring = (
      Math.sin(2 * Math.PI * 1046 * t) * 0.44 +
      Math.sin(2 * Math.PI * 1568 * t) * 0.36 +
      Math.sin(2 * Math.PI * 2489 * t) * 0.28 +
      Math.sin(2 * Math.PI * 3320 * t) * 0.18
    ) * envAD(t, 0.001, 0.14);
    const punch = Math.sin(2 * Math.PI * (85 + 210 * Math.exp(-t * 36)) * t) * envAD(t, 0.0015, 0.072) * 0.78;
    return ring + punch + shimmer[i] * envAD(t, 0.001, 0.032) * 0.55;
  }), 0.9, 1.48, 0.22);
}

// Jurus — tarikan energi anime berdenyut & menanjak.
function buildJurus() {
  const noise = rng(707);
  let p1 = 0, p2 = 0, air = 0;
  return finalize(makeBuffer(0.76, t => {
    const p = t / 0.76;
    const f1 = 185 * Math.pow(4.8, Math.pow(p, 1.15));
    const f2 = f1 * 1.498;
    p1 += (2 * Math.PI * f1) / sampleRate;
    p2 += (2 * Math.PI * f2) / sampleRate;
    const trem = 0.76 + 0.24 * Math.sin(2 * Math.PI * (14 + 26 * p) * t);
    const tone = (Math.sin(p1) * 0.5 + Math.sin(p1 * 2) * 0.2 + Math.sin(p2) * 0.34) * trem;
    const alpha = 0.025 + 0.28 * p;
    air += alpha * (noise() - air);
    const e = Math.sin(Math.pow(p, 0.62) * Math.PI) * (0.62 + 0.38 * p);
    return (tone * 0.62 + air * 0.65) * e;
  }), 0.88, 1.42, 0.2);
}

// Strike — tebasan roh jurus cepat & tajam.
function buildStrike() {
  const noise = rng(808);
  const raw = makeBuffer(0.5, () => noise());
  const slash = biquadBandpass(raw, 2800, 1.3);
  const edge = onePoleHighpass(raw, 5500);
  let phase = 0;
  return finalize(makeBuffer(0.5, (t, i) => {
    const f = 135 + 820 * Math.exp(-t * 15);
    phase += (2 * Math.PI * f) / sampleRate;
    const whip = Math.sin(phase) * envAD(t, 0.003, 0.13) * 0.55;
    const blade = (Math.sin(2 * Math.PI * 1980 * t) + 0.5 * Math.sin(2 * Math.PI * 2970 * t)) * envAD(t, 0.001, 0.095) * 0.22;
    return whip + blade + slash[i] * envAD(t, 0.004, 0.1) * 1.1 + edge[i] * envAD(t, 0.002, 0.06) * 0.65;
  }), 0.9, 1.72, 0.22);
}

// Burst — ledakan finisher jurus skala stadion.
function buildBurst() {
  const noise = rng(909);
  const raw = makeBuffer(0.95, () => noise());
  const boom = onePoleLowpass(raw, 620);
  const crackle = onePoleHighpass(raw, 3200);
  const metalNoise = biquadBandpass(raw, 1850, 2.1);
  let subPhase = 0;
  return finalize(makeBuffer(0.95, (t, i) => {
    const subFreq = 25 + 125 * Math.exp(-t * 15);
    subPhase += (2 * Math.PI * subFreq) / sampleRate;
    const sub = Math.sin(subPhase) * envAD(t, 0.002, 0.34) * 1.15;
    const steel = (
      Math.sin(2 * Math.PI * 192 * t) * 0.35 +
      Math.sin(2 * Math.PI * 314 * t) * 0.28 +
      Math.sin(2 * Math.PI * 529 * t) * 0.2
    ) * envAD(t, 0.002, 0.22);
    const snap = crackle[i] * envAD(t, 0.0008, 0.03) * 1.3;
    const tail = crackle[i] * envAD(t, 0.015, 0.18) * 0.45;
    return sub + boom[i] * envAD(t, 0.003, 0.28) * 1.35 + metalNoise[i] * envAD(t, 0.005, 0.2) * 0.65 + steel + snap + tail;
  }), 0.95, 2.25, 0.32);
}

// Round — jingle kemenangan ronde.
function buildRound() {
  const notes = [[0.0, 523.25], [0.11, 659.25], [0.22, 783.99]];
  return finalize(makeBuffer(0.75, t => {
    let sum = 0;
    for (const [start, freq] of notes) {
      if (t < start) continue;
      const lt = t - start;
      const e = envAD(lt, 0.005, 0.25);
      sum += (Math.sin(2 * Math.PI * freq * lt) * 0.65 + Math.sin(2 * Math.PI * freq * 2 * lt) * 0.22 + Math.sin(2 * Math.PI * freq * 3 * lt) * 0.08) * e;
    }
    return sum * 0.45;
  }), 0.84, 1.15, 0.18);
}

// Finish — akor penutup pertandingan megah.
function buildFinish() {
  const notes = [[0.0, 523.25], [0.08, 659.25], [0.16, 783.99], [0.25, 1046.5], [0.25, 1318.5]];
  return finalize(makeBuffer(1.1, t => {
    let sum = 0;
    for (const [start, freq] of notes) {
      if (t < start) continue;
      const lt = t - start;
      const e = envAD(lt, 0.01, 0.4);
      sum += (Math.sin(2 * Math.PI * freq * lt) * 0.6 + Math.sin(2 * Math.PI * freq * 2 * lt) * 0.2 + Math.sin(2 * Math.PI * freq * 0.5 * lt) * 0.16) * e;
    }
    return sum * 0.34;
  }), 0.88, 1.2, 0.22);
}

// Intro theme (3.2s): hentakan mesin awal, bassline arcade 138 BPM menanjak menuju titik benturan
// (~1.74s), jeda ketegangan tipis, lalu fanfare akor penutup penuh semangat!
function buildIntroTheme() {
  const seconds = 3.2;
  const clashAt = 1.736; // 0.56 * 3.1s
  const noise = rng(1201);
  const rawNoise = makeBuffer(seconds, () => noise());
  const hats = onePoleHighpass(rawNoise, 6800);
  const riser = biquadBandpass(rawNoise, 1900, 1.3);

  const beat = 60 / 138;
  const bassNotes = [73.42, 73.42, 87.31, 98.0, 73.42, 87.31, 110.0, 116.54]; // D2 riff hype
  const saw = phase => {
    const p = (phase / (2 * Math.PI)) % 1;
    return (p < 0 ? p + 1 : p) * 2 - 1;
  };

  let bassPhase = 0;
  let revPhase = 0;
  let kickPhase = 0;
  const raw = makeBuffer(seconds, (t, i) => {
    let sum = 0;

    // 1. Rev mesin turbo saat dua gear mulai meluncur
    if (t < clashAt) {
      const p = t / clashAt;
      const revFreq = 90 + 390 * Math.pow(p, 1.45);
      revPhase += (2 * Math.PI * revFreq) / sampleRate;
      const duck = t > clashAt - 0.14 ? Math.max(0.15, (clashAt - t) / 0.14) : 1;
      sum += (saw(revPhase) * 0.18 + Math.sin(revPhase * 2) * 0.12) * Math.min(1, p * 3.2) * duck;
      sum += riser[i] * Math.pow(p, 1.6) * 0.48 * duck;
    }

    // 2. Kick drum punchy 138 BPM (sebelum benturan + klimaks sesudah benturan)
    const beatIndex = Math.floor(t / beat);
    const beatPos = t - beatIndex * beat;
    const inDrop = t > clashAt - 0.14 && t < clashAt + 0.04;
    if (!inDrop && t < 2.95) {
      const kFreq = 46 + 150 * Math.exp(-beatPos * 30);
      kickPhase += (2 * Math.PI * kFreq) / sampleRate;
      sum += Math.sin(kickPhase) * envAD(beatPos, 0.002, 0.11) * (t > clashAt ? 0.62 : 0.48);
    } else {
      kickPhase = 0;
    }

    // 3. Hi-hat sinkopasi pendorong energi
    const eighth = Math.floor(t / (beat / 2));
    const eighthPos = t - eighth * (beat / 2);
    if (!inDrop && t > 0.18 && t < 2.85) {
      const accent = eighth % 2 === 1 ? 0.34 : 0.18;
      sum += hats[i] * envAD(eighthPos, 0.001, 0.028) * accent;
    }

    // 4. Bassline synth bergerigi sebelum benturan
    if (t < clashAt - 0.1) {
      const step = Math.floor(t / (beat / 2)) % bassNotes.length;
      const stepPos = t - Math.floor(t / (beat / 2)) * (beat / 2);
      const bf = bassNotes[step];
      bassPhase += (2 * Math.PI * bf) / sampleRate;
      const env = envAD(stepPos, 0.004, 0.14);
      sum += (saw(bassPhase) * 0.28 + Math.sin(bassPhase) * 0.36) * env * 0.72;
    }

    // 5. Fanfare akor heroik tepat setelah benturan
    if (t >= clashAt + 0.04) {
      const ft = t - (clashAt + 0.04);
      const chord = [146.83, 220.0, 293.66, 369.99, 440.0, 587.33]; // D major power chord megah
      let stab = 0;
      for (const [k, f] of chord.entries()) {
        const e = envAD(ft, 0.015, 0.92 - k * 0.06);
        stab += (Math.sin(2 * Math.PI * f * ft) * 0.55 + Math.sin(2 * Math.PI * f * 1.006 * ft) * 0.35 + saw(2 * Math.PI * f * ft) * 0.12) * e;
      }
      // Nada naik singkat penutup yang bikin semangat
      const arp = [[0.22, 587.33], [0.36, 739.99], [0.5, 880.0]];
      for (const [start, f] of arp) {
        if (ft < start) continue;
        const at = ft - start;
        stab += Math.sin(2 * Math.PI * f * at) * envAD(at, 0.008, 0.45) * 0.42;
      }
      sum += stab * 0.28;
    }

    return sum;
  });

  return finalize(onePoleLowpass(raw, 11500), 0.88, 1.38, 0.22);
}

// Benturan dua pelat baja berbeda menghantam serentak + boom sinematik stadion.
function buildDualClash({ seed, freqA, freqB, seconds = 0.56, power = 1.0 }) {
  const noise = rng(seed);
  const rawNoise = makeBuffer(seconds, () => noise());
  const snap = biquadBandpass(rawNoise, 3200, 1.2);
  const sparks = onePoleHighpass(rawNoise, 4600);
  const roar = onePoleLowpass(rawNoise, 900);
  const scrape = biquadBandpass(rawNoise, 1950, 2.0);
  const heroModes = [1.0, 1.56, 2.12, 2.89, 3.64, 4.52, 5.88];
  const rivalModes = [1.0, 1.47, 2.03, 2.74, 3.49, 4.21, 5.44];

  let subPhase = 0;
  const raw = makeBuffer(seconds, (t, i) => {
    const subFreq = 28 + (182 * power) * Math.exp(-t * 17);
    subPhase += (2 * Math.PI * subFreq) / sampleRate;
    const sub = Math.sin(subPhase) * envAD(t, 0.0012, 0.24 * power) * 1.38;

    let steel = 0;
    const modA = Math.sin(2 * Math.PI * (freqA * 1.2) * t) * Math.exp(-t * 14) * 3.8;
    const modB = Math.sin(2 * Math.PI * (freqB * 1.35) * t) * Math.exp(-t * 12) * 3.4;
    const ringDecay = 0.16 + 0.08 * power;
    for (const [k, r] of heroModes.entries()) {
      steel += Math.sin(2 * Math.PI * freqA * r * t + modA) * envAD(t, 0.0008, ringDecay / (1 + k * 0.4)) * (0.14 / (1 + k * 0.3));
    }
    for (const [k, r] of rivalModes.entries()) {
      steel += Math.sin(2 * Math.PI * freqB * r * t + modB) * envAD(t, 0.001, (ringDecay * 1.12) / (1 + k * 0.38)) * (0.14 / (1 + k * 0.3));
    }

    const crack = snap[i] * envAD(t, 0.0006, 0.02) * 2.6;
    const shock = roar[i] * envAD(t, 0.004, 0.22 * power) * 1.15;
    const sparkBurst = sparks[i] * envAD(t, 0.001, 0.12 * power) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 26 * t)) * 1.05;
    const rip = scrape[i] * envAD(t, 0.008, 0.17 * power) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 64 * t)) * 0.7;

    return sub + steel * 1.45 + crack + shock + sparkBurst + rip;
  });

  return finalize(raw, 0.96, 2.2, 0.32);
}

function buildIntroClash() {
  return buildDualClash({ seed: 1303, freqA: 340, freqB: 248, seconds: 1.05, power: 1.1 });
}

const builders = {
  count: buildCount,
  go: buildGo,
  select: buildSelect,
  boost: buildBoost,
  impact_1: () => buildDualClash({ seed: 301, freqA: 346, freqB: 254, seconds: 0.48, power: 0.78 }),
  impact_2: () => buildDualClash({ seed: 307, freqA: 378, freqB: 274, seconds: 0.44, power: 0.72 }),
  impact_3: () => buildDualClash({ seed: 313, freqA: 316, freqB: 232, seconds: 0.52, power: 0.84 }),
  impact_heavy: () => buildDualClash({ seed: 331, freqA: 336, freqB: 244, seconds: 0.85, power: 1.05 }),
  intro_theme: buildIntroTheme,
  intro_clash: buildIntroClash,
  wall_1: () => buildWall({ seed: 401, pitch: 1.0 }),
  wall_2: () => buildWall({ seed: 409, pitch: 1.14 }),
  spin: buildSpin,
  guard: buildGuard,
  jurus: buildJurus,
  strike: buildStrike,
  burst: buildBurst,
  round: buildRound,
  finish: buildFinish,
};

await mkdir(outDir, { recursive: true });
let total = 0;
for (const [name, build] of Object.entries(builders)) {
  const data = wavBytes(build());
  total += data.length;
  await writeFile(resolve(outDir, name + '.wav'), data);
  console.log(`${name}.wav — ${(data.length / 1024).toFixed(1)} KB`);
}
console.log(`Total 44.1kHz audio assets: ${(total / 1024).toFixed(1)} KB`);
