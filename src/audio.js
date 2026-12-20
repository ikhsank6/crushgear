const assetUrl = name => {
  const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : './';
  return `${base}audio/${name}.wav`;
};

const recipes = {
  count: { level: 0.56, files: ['count'], fallback: [740, 680, 0.11, 'sine', 0.16] },
  go: { level: 0.74, files: ['go'], fallback: [580, 880, 0.28, 'triangle', 0.2] },
  select: { level: 0.42, files: ['select'], fallback: [980, 1280, 0.08, 'sine', 0.1] },
  boost: { level: 0.64, pitchSpread: 0.07, files: ['boost'], fallback: [95, 240, 0.28, 'sawtooth', 0.12] },
  impact: {
    level: 0.98,
    pitchSpread: 0.06,
    cooldown: 0.095,
    files: ['impact_1', 'impact_2', 'impact_3'],
    heavy: 'impact_heavy',
    heavyAt: 0.62,
    fallback: [155, 42, 0.2, 'triangle', 0.24],
  },
  intro_theme: { level: 0.68, files: ['intro_theme'], fallback: [146, 293, 1.2, 'sawtooth', 0.08] },
  intro_clash: { level: 1.0, files: ['intro_clash'], fallback: [195, 32, 0.65, 'sawtooth', 0.3] },
  wall: {
    level: 0.68,
    pitchSpread: 0.07,
    cooldown: 0.085,
    files: ['wall_1', 'wall_2'],
    fallback: [210, 62, 0.14, 'square', 0.1],
  },
  spin: { level: 0.7, files: ['spin'], fallback: [640, 180, 0.42, 'triangle', 0.12] },
  guard: { level: 0.78, files: ['guard'], fallback: [880, 1320, 0.22, 'triangle', 0.16] },
  jurus: { level: 0.82, files: ['jurus'], fallback: [260, 1040, 0.48, 'sawtooth', 0.17] },
  strike: { level: 0.8, files: ['strike'], fallback: [520, 95, 0.42, 'square', 0.16] },
  burst: { level: 0.98, files: ['burst'], fallback: [115, 26, 0.75, 'sawtooth', 0.28] },
  round: { level: 0.72, files: ['round'], fallback: [520, 780, 0.36, 'triangle', 0.16] },
  finish: { level: 0.82, files: ['finish'], fallback: [523, 1046, 0.55, 'triangle', 0.18] },
};

export const SOUND_IDS = [...new Set(
  Object.values(recipes).flatMap(recipe => (recipe.heavy ? [...recipe.files, recipe.heavy] : recipe.files)),
)];

export class Sound {
  constructor() {
    this.volume = 0.55;
    this.context = null;
    this.output = null;
    this.buffers = new Map();
    this.loading = null;
    this.lastPlayed = {};
    this.lastVariant = {};
    this.decoding = new Map();
    this.active = new Map();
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
      return;
    }
    // Kompresor ringan menjaga benturan keras & ledakan jurus tetap padat tanpa pecah.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 12;
    limiter.ratio.value = 5.5;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.13;
    limiter.connect(context.destination);
    this.output = limiter;
  }

  loadFile(id) {
    if (this.buffers.has(id) || !this.context?.decodeAudioData || typeof fetch !== 'function') return Promise.resolve();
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
    this.loading = Promise.allSettled(SOUND_IDS.map(id => this.loadFile(id)));
    return this.loading;
  }

  stop(kind) {
    const node = this.active.get(kind);
    if (!node) return;
    try { node.stop(); } catch { /* sudah berhenti */ }
    this.active.delete(kind);
  }

  // Teriakan karakter anime memakai Web Speech API dengan karakter pitch/tempo tiap pilot.
  shout(text, voice = {}) {
    if (this.volume <= 0 || !text) return false;
    const synth = globalThis.speechSynthesis;
    const Utterance = globalThis.SpeechSynthesisUtterance;
    if (!synth || typeof Utterance !== 'function') return false;
    try {
      synth.cancel();
      const utterance = new Utterance(text);
      utterance.lang = 'id-ID';
      utterance.volume = Math.min(1, Math.max(0.1, this.volume));
      utterance.pitch = voice.pitch ?? 1.15;
      utterance.rate = voice.rate ?? 1.16;
      const voices = synth.getVoices?.() ?? [];
      const idVoices = voices.filter(v => v.lang?.toLowerCase().startsWith('id'));
      const pool = idVoices.length ? idVoices : voices;
      if (pool.length) {
        const preferred = voice.female
          ? pool.find(v => /gadis|damayanti|female|woman|zira|samantha|putri|ayu/i.test(v.name))
          : pool.find(v => /ardika|male|man|daniel|david|budi|andi/i.test(v.name));
        utterance.voice = preferred ?? pool[0];
      }
      synth.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  stopShout() {
    try { globalThis.speechSynthesis?.cancel(); } catch { /* abaikan */ }
  }

  playOffset(kind, offsetSec = 0, strength = 1) {
    const recipe = recipes[kind];
    const context = this.context;
    if (!recipe || !context || context.state !== 'running' || this.volume <= 0) return false;
    const buffer = this.pickBuffer(kind, recipe, strength);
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

  pickBuffer(kind, recipe, strength) {
    if (recipe.heavy && strength >= (recipe.heavyAt ?? 0.72) && this.buffers.has(recipe.heavy)) {
      return this.buffers.get(recipe.heavy);
    }
    const available = recipe.files.filter(id => this.buffers.has(id));
    if (!available.length) return null;
    if (available.length === 1) return this.buffers.get(available[0]);
    // Hindari memilih variasi yang sama dua kali berturut-turut agar benturan terasa hidup.
    const previous = this.lastVariant[kind];
    const pool = available.length > 1 ? available.filter(id => id !== previous) : available;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastVariant[kind] = chosen;
    return this.buffers.get(chosen);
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
    const gainLevel = power * recipe.level * this.volume;
    const destination = this.output ?? context.destination;
    const buffer = this.pickBuffer(kind, recipe, power);
    if (buffer && context.createBufferSource) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      if (recipe.pitchSpread) {
        // Benturan lebih kuat terdengar sedikit lebih berat/rendah, senggolan lebih tajam.
        const weight = kind === 'impact' ? 1.07 - power * 0.14 : 1;
        source.playbackRate.value = weight + (Math.random() * 2 - 1) * recipe.pitchSpread;
      }
      gain.gain.setValueAtTime(gainLevel, time);
      source.connect(gain).connect(destination);
      source.start(time);
      return;
    }

    // Cadangan synth ringan jika berkas WAV belum selesai didekode.
    if (!context.createOscillator) return;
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
