/**
 * Lightweight Web Audio procedural soundscape for FLOODLINE V2.
 * Synthesizes monsoon rain, canal water ambiance, truck engine hum,
 * boat outboard motor, pump hum, and interaction cues with zero external audio assets.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private boatOsc: OscillatorNode | null = null;
  private boatGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;

  unlock(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.35;
      master.connect(ctx.destination);

      // Filtered white noise loop for gentle monsoon rain ambiance
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.04 * w) / 1.04;
        data[i] = last * 2.2;
      }
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1150;
      rainFilter.Q.value = 0.65;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter).connect(rainGain).connect(master);
      rainSrc.start();

      // Utility Truck low diesel rumble
      const truckOsc = ctx.createOscillator();
      truckOsc.type = 'sawtooth';
      truckOsc.frequency.value = 54;
      const truckFilter = ctx.createBiquadFilter();
      truckFilter.type = 'lowpass';
      truckFilter.frequency.value = 180;
      const truckGain = ctx.createGain();
      truckGain.gain.value = 0;
      truckOsc.connect(truckFilter).connect(truckGain).connect(master);
      truckOsc.start();

      // Rescue Boat outboard motor hum
      const boatOsc = ctx.createOscillator();
      boatOsc.type = 'triangle';
      boatOsc.frequency.value = 68;
      const boatFilter = ctx.createBiquadFilter();
      boatFilter.type = 'lowpass';
      boatFilter.frequency.value = 220;
      const boatGain = ctx.createGain();
      boatGain.gain.value = 0;
      boatOsc.connect(boatFilter).connect(boatGain).connect(master);
      boatOsc.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.rainGain = rainGain;
      this.engineOsc = truckOsc;
      this.engineGain = truckGain;
      this.boatOsc = boatOsc;
      this.boatGain = boatGain;
      this.unlocked = true;
    } catch {
      // Audio unavailable in headless / restricted environments
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
  }

  update(params: { rainEnabled: boolean; vehicleId: 'boat' | 'truck' | null; vehicleSpeed: number }): void {
    if (!this.unlocked || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const spd = Math.abs(params.vehicleSpeed);
    this.rainGain?.gain.setTargetAtTime(params.rainEnabled ? 0.14 : 0.02, t, 0.25);

    if (params.vehicleId === 'truck') {
      this.engineOsc?.frequency.setTargetAtTime(50 + spd * 7.5, t, 0.08);
      this.engineGain?.gain.setTargetAtTime(0.08 + Math.min(0.14, spd * 0.014), t, 0.1);
      this.boatGain?.gain.setTargetAtTime(0, t, 0.15);
    } else if (params.vehicleId === 'boat') {
      this.boatOsc?.frequency.setTargetAtTime(64 + spd * 9.0, t, 0.08);
      this.boatGain?.gain.setTargetAtTime(0.07 + Math.min(0.14, spd * 0.016), t, 0.1);
      this.engineGain?.gain.setTargetAtTime(0, t, 0.15);
    } else {
      this.engineGain?.gain.setTargetAtTime(0, t, 0.2);
      this.boatGain?.gain.setTargetAtTime(0, t, 0.2);
    }
  }

  playChime(kind: 'info' | 'success' | 'vehicle' = 'info'): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'success' ? 'sine' : 'triangle';
    const f1 = kind === 'success' ? 523.25 : kind === 'vehicle' ? 196 : 392;
    const f2 = kind === 'success' ? 783.99 : kind === 'vehicle' ? 246.94 : 440;
    osc.frequency.setValueAtTime(f1, now);
    osc.frequency.exponentialRampToValueAtTime(f2, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // Ignore close error
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
