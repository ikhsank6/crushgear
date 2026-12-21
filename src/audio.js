import { gearIds } from './config.js';

export const CORE_SOUND_FILES = {
  count: 'count.wav',
  go: 'go.wav',
  select: 'select.wav',
  boost: 'boost.wav',
  spin: 'spin.wav',
  jurus: 'jurus.wav',
  strike: 'strike.wav',
  round: 'round.wav',
  finish: 'finish.wav',
  intro_theme: 'intro_theme.wav',
  arena_bgm: 'arena_bgm.mp3',
  clash_steel: 'clash_steel.mp3',
  // Aset studio ElevenLabs (MP3 44.1 kHz).
  impact_1: 'impact_1.mp3',
  impact_2: 'impact_2.mp3',
  impact_3: 'impact_3.mp3',
  impact_heavy: 'impact_heavy.mp3',
  intro_clash: 'intro_clash.mp3',
  wall_1: 'wall_1.mp3',
  wall_2: 'wall_2.mp3',
  burst: 'burst.mp3',
  guard: 'guard.mp3',
  gear_motor: 'gear_motor.mp3',
  gear_grind: 'gear_grind.mp3',
  gear_launch: 'gear_launch.mp3',
  home_bgm: 'home_bgm.mp3',
};

const shoutFiles = {};
for (const id of gearIds) {
  shoutFiles[`shout_${id}`] = `shout_${id}.mp3`;
  for (const rivalId of gearIds) {
    if (rivalId !== id) shoutFiles[`shout_${id}_vs_${rivalId}`] = `shout_${id}_vs_${rivalId}.mp3`;
  }
}

export const SOUND_FILES = { ...CORE_SOUND_FILES, ...shoutFiles };

const assetUrl = id => {
  const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './';
  const version = typeof __AUDIO_VERSION__ !== 'undefined' ? __AUDIO_VERSION__ : '';
  return `${base}audio/${SOUND_FILES[id]}${version ? `?v=${version}` : ''}`;
};

// Semua sampel benturan sudah dinormalisasi puncak ke ~0 dB lewat ffmpeg.
const sampleGain = {};

const recipes = {
  count: { level: 0.56, files: ['count'], fallback: [740, 680, 0.11, 'sine', 0.16] },
  go: { level: 0.74, files: ['go'], fallback: [580, 880, 0.28, 'triangle', 0.2] },
  select: { level: 0.42, files: ['select'], fallback: [980, 1280, 0.08, 'sine', 0.1] },
  boost: { level: 0.64, pitchSpread: 0.07, files: ['boost'], fallback: [95, 240, 0.28, 'sawtooth', 0.12] },
  impact: {
    level: 0.98,
    pitchSpread: 0.05,
    cooldown: 0.095,
    files: ['impact_1', 'impact_2', 'impact_3'],
    heavy: 'impact_heavy',
    heavyAt: 0.81,
    fallback: [155, 42, 0.2, 'triangle', 0.24],
  },
  intro_theme: { level: 0.62, files: ['intro_theme'], fallback: [146, 293, 1.2, 'sawtooth', 0.08] },
  intro_clash: { level: 1.0, files: ['intro_clash'], fallback: [195, 32, 0.65, 'sawtooth', 0.3] },
  wall: {
    level: 0.72,
    pitchSpread: 0.07,
    cooldown: 0.085,
    files: ['wall_1', 'wall_2'],
    fallback: [210, 62, 0.14, 'square', 0.1],
  },
  spin: { level: 0.7, files: ['spin'], fallback: [640, 180, 0.42, 'triangle', 0.12] },
  guard: { level: 0.72, files: ['guard'], fallback: [880, 1320, 0.22, 'triangle', 0.16] },
  jurus: { level: 0.48, files: ['jurus'], fallback: [260, 1040, 0.48, 'sawtooth', 0.14] },
  strike: { level: 0.56, files: ['strike'], fallback: [520, 95, 0.42, 'square', 0.14] },
  burst: { level: 0.68, files: ['burst'], fallback: [115, 26, 0.75, 'sawtooth', 0.22] },
  arena_bgm: { level: 0.34, files: ['arena_bgm'] },
  clash_steel: { level: 0.78, pitchSpread: 0.1, files: ['clash_steel'] },
  gear_motor: { level: 0.28, files: ['gear_motor'] },
  gear_grind: { level: 0.4, files: ['gear_grind'] },
  gear_launch: { level: 0.72, files: ['gear_launch'] },
  round: { level: 0.72, files: ['round'], fallback: [520, 780, 0.36, 'triangle', 0.16] },
  finish: { level: 0.82, files: ['finish'], fallback: [523, 1046, 0.55, 'triangle', 0.18] },
  home_bgm: { level: 0.36, files: ['home_bgm'] },
};

export const SOUND_IDS = Object.keys(SOUND_FILES);

export class Sound {
  constructor() {
    this.volume = 0.55;
    this.context = null;
    this.output = null;
    this.voiceOutput = null;
    this.sfxBus = null;
    this.buffers = new Map();
    this.loading = null;
    this.lastPlayed = {};
    this.lastVariant = {};
    this.decoding = new Map();
    this.active = new Map();
    this.loops = new Map();
  }

  unlock() {
    if (!globalThis.AudioContext) return false;
    if (!this.context) {
      this.context = new AudioContext();
      this.buildOutput();
    }
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    this.preload();
    return this.context.state === 'running';
  }

  buildOutput() {
    const context = this.context;
    if (!context?.createDynamicsCompressor) {
      this.output = context?.destination ?? null;
      this.voiceOutput = this.output;
      this.sfxBus = null;
      return;
    }
    // Jalur SFX lewat bus terpisah supaya bisa otomatis dikecilkan (ducking) saat pilot berteriak.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 5.5;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.13;
    limiter.connect(context.destination);

    const sfxBus = context.createGain ? context.createGain() : null;
    if (sfxBus) {
      sfxBus.gain.value = 1;
      sfxBus.connect(limiter);
      this.sfxBus = sfxBus;
      this.output = sfxBus;
    } else {
      this.sfxBus = null;
      this.output = limiter;
    }

    // Jalur vokal terpisah agar teriakan jurus selalu lebih menonjol daripada ledakan/tabrakan.
    this.voiceOutput = context.destination;
  }

  duckSfx(active) {
    const bus = this.sfxBus;
    const context = this.context;
    if (!bus?.gain?.setTargetAtTime || !context) return;
    bus.gain.setTargetAtTime(active ? 0.36 : 1, context.currentTime, active ? 0.03 : 0.18);
  }

  loadFile(id) {
    if (!SOUND_FILES[id] || this.buffers.has(id) || !this.context?.decodeAudioData || typeof fetch !== 'function') {
      return Promise.resolve();
    }
    if (this.decoding.has(id)) return this.decoding.get(id);
    const task = (async () => {
      try {
        const response = await fetch(assetUrl(id));
        if (!response.ok) return;
        const bytes = await response.arrayBuffer();
        const buffer = await this.context.decodeAudioData(bytes);
        this.buffers.set(id, buffer);
      } finally {
        this.decoding.delete(id);
      }
    })();
    this.decoding.set(id, task);
    return task;
  }

  preload(priority = []) {
    if (!this.context?.decodeAudioData || typeof fetch !== 'function') return null;
    if (priority.length) return Promise.allSettled(priority.map(id => this.loadFile(id)));
    if (this.loading) return this.loading;
    // Muat inti SFX, musik garasi, dan preview teriakan dulu; klip _vs_ dimuat saat duel dimulai.
    const initial = [...Object.keys(CORE_SOUND_FILES), ...gearIds.map(id => `shout_${id}`)];
    this.loading = Promise.allSettled(initial.map(id => this.loadFile(id)));
    return this.loading;
  }

  preloadMatch(playerId, rivalId) {
    if (!playerId || !rivalId) return null;
    return this.preload([`shout_${playerId}_vs_${rivalId}`, `shout_${rivalId}_vs_${playerId}`]);
  }

  stop(kind) {
    const node = this.active.get(kind);
    if (!node) return;
    try { node.stop(); } catch { /* sudah berhenti */ }
    this.active.delete(kind);
  }

  playOffset(kind, offsetSec = 0, strength = 1) {
    const recipe = recipes[kind];
    const context = this.context;
    if (!recipe || !context || context.state !== 'running' || this.volume <= 0) return false;
    const buffer = this.buffers.get(this.pickFile(kind, recipe, strength));
    if (!buffer || !context.createBufferSource) return false;
    const safeOffset = Math.max(0, offsetSec);
    if (safeOffset >= buffer.duration) return false;
    this.stop(kind);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(Math.min(1, Math.max(0.08, strength)) * recipe.level * this.volume, context.currentTime);
    source.connect(gain).connect(this.output ?? context.destination);
    source.onended = () => { if (this.active.get(kind) === source) this.active.delete(kind); };
    this.active.set(kind, source);
    source.start(context.currentTime, safeOffset);
    return true;
  }

  playLoop(kind = 'home_bgm', strength = 1) {
    const recipe = recipes[kind];
    const context = this.context;
    if (!recipe || !context || context.state !== 'running' || this.volume <= 0) return false;
    if (this.loops.has(kind)) return true;
    const buffer = this.buffers.get(this.pickFile(kind, recipe, strength));
    if (!buffer || !context.createBufferSource) return false;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    const target = Math.min(1, Math.max(0.05, strength)) * recipe.level * this.volume;
    gain.gain.setValueAtTime(0.001, context.currentTime);
    gain.gain.setTargetAtTime(target, context.currentTime, kind === 'gear_grind' ? 0.025 : 0.14);
    source.connect(gain).connect(this.output ?? context.destination);
    source.onended = () => { if (this.loops.get(kind)?.source === source) this.loops.delete(kind); };
    this.loops.set(kind, { source, gain, level: recipe.level, strength });
    source.start(context.currentTime);
    return true;
  }

  stopLoop(kind = 'home_bgm') {
    const entry = this.loops.get(kind);
    if (!entry) return;
    this.loops.delete(kind);
    const context = this.context;
    try {
      if (context && entry.gain?.gain?.linearRampToValueAtTime) {
        const now = context.currentTime;
        entry.gain.gain.cancelScheduledValues(now);
        entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
        entry.gain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
        entry.source.stop(now + 0.38);
      } else {
        entry.source.stop();
      }
    } catch { /* sudah berhenti */ }
  }

  syncVolume() {
    const context = this.context;
    if (!context) return;
    for (const entry of this.loops.values()) {
      const target = Math.max(0.0001, entry.strength * entry.level * this.volume);
      entry.gain.gain.setTargetAtTime?.(target, context.currentTime, 0.08);
    }
  }

  updateArenaLoops({ active = false, music = true, cutin = false, speed = 0, boost = false, grinding = false } = {}) {
    const context = this.context;
    if (!active || !context || context.state !== 'running' || this.volume <= 0) {
      this.stopArenaLoops();
      return;
    }
    if (music) this.playLoop('arena_bgm');
    else this.stopLoop('arena_bgm');
    // Biarkan musik berlanjut selama animasi jurus. Volume turun otomatis saat pilot bicara.
    if (cutin) {
      this.stopLoop('gear_motor');
      this.stopLoop('gear_grind');
      return;
    }
    this.playLoop('gear_motor', 0.55);
    const motor = this.loops.get('gear_motor');
    if (motor) {
      const norm = Math.max(0, Math.min(1, speed / 9));
      const rate = 0.8 + norm * 0.42 + (boost ? 0.2 : 0);
      motor.source.playbackRate?.setTargetAtTime?.(rate, context.currentTime, 0.08);
      motor.strength = 0.45 + norm * 0.4 + (boost ? 0.25 : 0);
      motor.gain.gain.setTargetAtTime?.(Math.max(0.0001, motor.strength * motor.level * this.volume), context.currentTime, 0.08);
    }
    if (grinding) {
      this.playLoop('gear_grind', 0.85);
      const grind = this.loops.get('gear_grind');
      if (grind) {
        grind.source.playbackRate?.setTargetAtTime?.(boost ? 1.24 : 1, context.currentTime, 0.05);
        grind.strength = 0.9;
        grind.gain.gain.setTargetAtTime?.(Math.max(0.0001, grind.strength * grind.level * this.volume), context.currentTime, 0.05);
      }
    } else if (this.loops.get('gear_grind')?.strength) {
      const grind = this.loops.get('gear_grind');
      grind.strength = 0;
      grind.gain.gain.setTargetAtTime?.(0.0001, context.currentTime, 0.12);
    }
  }

  stopArenaLoops() {
    this.stopLoop('arena_bgm');
    this.stopLoop('gear_motor');
    this.stopLoop('gear_grind');
  }

  // Teriakan karakter anime ElevenLabs: "Ayo <Gear>! <Jurus>, kalahkan <Lawan>!" tanpa fallback robotik.
  shout(pilotId, targetId = null) {
    if (this.volume <= 0 || !pilotId) return false;
    const matchKey = targetId && targetId !== pilotId ? `shout_${pilotId}_vs_${targetId}` : null;
    const fallbackKey = `shout_${pilotId}`;
    const buffer = (matchKey && this.buffers.get(matchKey)) || this.buffers.get(fallbackKey);
    const context = this.context;
    if (!buffer) {
      if (matchKey) this.loadFile(matchKey);
      this.loadFile(fallbackKey);
      return false;
    }
    if (context?.state !== 'running' || !context.createBufferSource) return false;
    this.stopShout();
    this.duckSfx(true);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.setValueAtTime(Math.min(1.85, this.volume * 1.9), context.currentTime);
    source.connect(gain).connect(this.voiceOutput ?? context.destination);
    source.onended = () => {
      if (this.active.get('shout') === source) {
        this.active.delete('shout');
        this.duckSfx(false);
      }
    };
    this.active.set('shout', source);
    source.start(context.currentTime);
    return true;
  }

  stopShout() {
    this.stop('shout');
    this.duckSfx(false);
  }

  pickFile(kind, recipe, strength) {
    if (recipe.heavy && strength >= (recipe.heavyAt ?? 0.62) && this.buffers.has(recipe.heavy)) {
      return recipe.heavy;
    }
    const available = recipe.files.filter(id => this.buffers.has(id));
    if (!available.length) return null;
    if (available.length === 1) return available[0];
    const previous = this.lastVariant[kind];
    const pool = available.length > 1 ? available.filter(id => id !== previous) : available;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastVariant[kind] = chosen;
    return chosen;
  }

  play(kind, strength = 1) {
    const recipe = recipes[kind];
    const context = this.context;
    if (!recipe || !context || context.state !== 'running' || this.volume <= 0) return;

    const time = context.currentTime;
    if (recipe.cooldown) {
      if (time - (this.lastPlayed[kind] ?? -Infinity) < recipe.cooldown) return;
      this.lastPlayed[kind] = time;
    }

    const power = Math.min(1, Math.max(0.08, strength));
    // Lapisi hentakan dengan denting baja setelah pemeriksaan cooldown.
    if (kind === 'impact') this.play('clash_steel', power * power);
    const gainLevel = power * recipe.level * this.volume;
    const destination = this.output ?? context.destination;
    const file = this.pickFile(kind, recipe, power);
    const buffer = this.buffers.get(file);
    if (buffer && context.createBufferSource) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      if (recipe.pitchSpread) {
        const weight = kind === 'impact' ? 1.07 - power * 0.14 : 1;
        source.playbackRate.value = weight + (Math.random() * 2 - 1) * recipe.pitchSpread;
      }
      gain.gain.setValueAtTime(gainLevel * (sampleGain[file] ?? 1), time);
      source.connect(gain).connect(destination);
      source.start(time);
      return;
    }

    // Cadangan synth ringan jika berkas belum selesai didekode.
    if (!context.createOscillator || !recipe.fallback) return;
    const [from, to, length, type, level] = recipe.fallback;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, time);
    oscillator.frequency.exponentialRampToValueAtTime(to, time + length);
    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.linearRampToValueAtTime(level * this.volume * power, time + 0.016);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + length);
    oscillator.connect(envelope).connect(destination);
    oscillator.start(time);
    oscillator.stop(time + length);
  }
}
