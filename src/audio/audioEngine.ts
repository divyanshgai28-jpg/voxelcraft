import { BlockSoundGroup } from '../blocks/blockRegistry';

/** Procedural Web Audio API sound synthesizer (zero external audio files, 100% offline) */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    // Create reusable white noise buffer
    const len = this.ctx.sampleRate * 0.4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
  }

  private freqFor(group: BlockSoundGroup): number {
    switch (group) {
      case 'stone': return 220;
      case 'wood': return 180;
      case 'grass': return 340;
      case 'leaves': return 520;
      case 'sand': return 680;
      case 'snow': return 780;
      case 'glass': return 1100;
      case 'wool': return 240;
      case 'water': return 460;
    }
  }

  playBreak(group: BlockSoundGroup): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const baseFreq = this.freqFor(group);

    // Filtered noise burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = group === 'glass' ? 'highpass' : 'bandpass';
    filter.frequency.setValueAtTime(baseFreq * (0.9 + Math.random() * 0.25), now);
    filter.Q.value = group === 'glass' ? 2.5 : 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (group === 'glass' ? 0.18 : 0.14));

    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.2);

    // Subtle tonal thud
    const osc = this.ctx.createOscillator();
    osc.type = group === 'glass' ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(baseFreq * 0.55, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.25, now + 0.09);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.08 * this.volume, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playPlace(group: BlockSoundGroup): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const base = this.freqFor(group) * 0.85;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.065);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playStep(group: BlockSoundGroup): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.freqFor(group) * (1.2 + Math.random() * 0.4), now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.07);
  }

  playHit(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.2 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playPickup(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.07);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.1 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playCraft(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.09 * this.volume, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.12);
      osc.connect(gain).connect(this.ctx!.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.13);
    });
  }

  playEat(): void {
    if (!this.ctx || !this.noiseBuffer || this.volume <= 0.01) return;
    for (let i = 0; i < 3; i++) {
      const t = this.ctx.currentTime + i * 0.09;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950 + i * 160;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.1 * this.volume, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(filter).connect(g).connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.07);
    }
  }

  playClick(): void {
    if (!this.ctx || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.06 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }
}
