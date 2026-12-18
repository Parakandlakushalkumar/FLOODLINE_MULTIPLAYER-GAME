/**
 * Original procedural Web Audio API soundscape for FLOODLINE: DELTA DISPATCH.
 * Starts muted by default; user gesture unlocks playback.
 * Produces soft monsoon rainfall, subtle hum, and gentle confirmation chimes (no emergency-like alarms).
 */
class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private ambienceStarted = false;
  private enabled = false;
  private masterVol = 0.6;
  private ambienceVol = 0.35;
  private effectsVol = 0.7;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();
      this.ambienceGain.connect(this.masterGain);
      this.effectsGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
    }
    return this.ctx;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.ambienceGain || !this.effectsGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.enabled ? this.masterVol : 0, now, 0.08);
    this.ambienceGain.gain.setTargetAtTime(this.ambienceVol * 0.25, now, 0.12);
    this.effectsGain.gain.setTargetAtTime(this.effectsVol * 0.35, now, 0.05);
  }

  configure(opts: { enabled: boolean; masterVolume: number; ambienceVolume: number; effectsVolume: number }): void {
    this.enabled = opts.enabled;
    this.masterVol = opts.masterVolume;
    this.ambienceVol = opts.ambienceVolume;
    this.effectsVol = opts.effectsVolume;

    if (opts.enabled) {
      const ctx = this.ensureContext();
      if (ctx) {
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        if (!this.ambienceStarted) {
          this.startAmbience(ctx);
        }
      }
    }
    this.applyVolumes();
  }

  private startAmbience(ctx: AudioContext): void {
    if (!this.ambienceGain) return;
    this.ambienceStarted = true;

    // Soft filtered pink-ish noise loop simulating gentle monsoon rainfall
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.045;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.65;

    noise.connect(filter);
    filter.connect(this.ambienceGain);
    noise.start();

    // Very soft low utility hum
    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 58;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.06;
    hum.connect(humGain);
    humGain.connect(this.ambienceGain);
    hum.start();
  }

  playTone(kind: 'click' | 'confirm' | 'lock' | 'ping' | 'phase' | 'warn'): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'click') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (kind === 'confirm') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.11);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (kind === 'lock') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(392, now);
      osc.frequency.setValueAtTime(587.33, now + 0.08);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'ping') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (kind === 'phase') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.setValueAtTime(440, now + 0.12);
      osc.frequency.setValueAtTime(523.25, now + 0.24);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.5);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.16);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.effectsGain);
      osc.start(now);
      osc.stop(now + 0.22);
    }
  }
}

export const soundEngine = new ProceduralAudio();
