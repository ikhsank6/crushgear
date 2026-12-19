export class Sound {
  constructor() {
    this.volume = 0.55;
    this.context = null;
    this.lastImpact = 0;
  }

  unlock() {
    if (!globalThis.AudioContext) return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
  }

  play(kind, strength = 1) {
    const context = this.context;
    if (!context || context.state !== 'running' || this.volume <= 0) return;
    const time = context.currentTime;
    const sounds = {
      count: [510, 490, 0.09, 'sine', 0.15],
      go: [580, 850, 0.22, 'triangle', 0.18],
      boost: [75, 190, 0.24, 'sawtooth', 0.11],
      impact: [147, 38, 0.16, 'triangle', 0.23],
      round: [380, 575, 0.31, 'triangle', 0.15],
      wall: [210, 60, 0.12, 'square', 0.08],
      jurus: [260, 1040, 0.42, 'sawtooth', 0.16],
      strike: [520, 90, 0.5, 'square', 0.16],
  burst: [120, 28, 0.7, 'sawtooth', 0.3],
    };
    if (kind === 'impact') {
      if (time - this.lastImpact < 0.12) return;
      this.lastImpact = time;
    }
    if (!sounds[kind]) return;
    const [from, to, length, type, level] = sounds[kind];
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, time);
    oscillator.frequency.exponentialRampToValueAtTime(to, time + length);
    envelope.gain.setValueAtTime(0.001, time);
    envelope.gain.linearRampToValueAtTime(level * this.volume * strength, time + 0.016);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + length);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + length);
  }
}
