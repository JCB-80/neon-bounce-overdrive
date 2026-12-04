import { GAME_CONFIG } from '../config/gameConfig';

export class AudioMasterClock {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicPunchEq: BiquadFilterNode | null = null;
  private musicSource: AudioBufferSourceNode | null = null;
  private activeBuffer: AudioBuffer | null = null;
  private startAudioTime = 0;
  private pausedOffsetSec = 0;
  private playbackRate = 1.0;
  private syncOffsetSec = 0;
  private running = false;

  constructor(initialSyncSec = 0) {
    this.setSyncOffset(initialSyncSec);
  }

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;
      this.masterGain.connect(this.ctx.destination);

      // Interactive stem-emulation chain: Filter (muffle-on-miss) -> Punch EQ (hit accent) -> Music Gain -> Master
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 20000;
      this.musicFilter.Q.value = 0.7;

      this.musicPunchEq = this.ctx.createBiquadFilter();
      this.musicPunchEq.type = 'peaking';
      this.musicPunchEq.frequency.value = 2200;
      this.musicPunchEq.Q.value = 0.9;
      this.musicPunchEq.gain.value = 0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.92;

      this.musicFilter.connect(this.musicPunchEq);
      this.musicPunchEq.connect(this.musicGain);
      this.musicGain.connect(this.masterGain);
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getContext(): AudioContext {
    return this.ensureContext();
  }

  getMasterGain(): GainNode {
    this.ensureContext();
    return this.masterGain!;
  }

  setSyncOffset(sec: number): void {
    this.syncOffsetSec = Math.max(
      GAME_CONFIG.SYNC_OFFSET_MIN_SEC,
      Math.min(GAME_CONFIG.SYNC_OFFSET_MAX_SEC, sec)
    );
  }

  getSyncOffset(): number {
    return this.syncOffsetSec;
  }

  start(buffer: AudioBuffer, offsetSec = 0, rate = 1.0): void {
    const ctx = this.ensureContext();
    this.stop();
    this.activeBuffer = buffer;
    this.playbackRate = rate;
    this.pausedOffsetSec = Math.max(0, offsetSec);

    const startNow = () => {
      if (!this.activeBuffer || this.musicSource) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      src.connect(this.musicFilter || this.masterGain!);
      const now = ctx.currentTime;
      if (this.musicFilter && this.musicGain && this.musicPunchEq) {
        this.musicFilter.frequency.cancelScheduledValues(now);
        this.musicFilter.frequency.setValueAtTime(20000, now);
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(0.92, now);
        this.musicPunchEq.gain.cancelScheduledValues(now);
        this.musicPunchEq.gain.setValueAtTime(0, now);
      }
      src.start(now, this.pausedOffsetSec);
      this.musicSource = src;
      this.startAudioTime = now - this.pausedOffsetSec / rate;
      this.running = true;
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(startNow).catch(startNow);
    } else {
      startNow();
    }
  }

  pause(): number {
    if (!this.running || !this.ctx) return this.pausedOffsetSec;
    const t = this.getSongTimeSec();
    this.stop();
    this.pausedOffsetSec = Math.max(0, t);
    return this.pausedOffsetSec;
  }

  resume(rate = this.playbackRate): void {
    if (!this.activeBuffer) return;
    this.start(this.activeBuffer, this.pausedOffsetSec, rate);
  }

  stop(): void {
    if (this.musicSource) {
      try {
        this.musicSource.stop();
        this.musicSource.disconnect();
      } catch {
        // already stopped
      }
      this.musicSource = null;
    }
    this.running = false;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Hardware-clock synchronized song position: T_song = (T_audio - T_start) * rate - delta_sync */
  getSongTimeSec(): number {
    if (!this.running || !this.ctx) return this.pausedOffsetSec;
    const raw = (this.ctx.currentTime - this.startAudioTime) * this.playbackRate;
    return raw - this.syncOffsetSec;
  }

  /** Musical "playing the track" feedback: opens filter crystal-clear + transient presence punch on beat hit! */
  triggerHitPunch(isPerfect: boolean): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain || !this.musicPunchEq) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setTargetAtTime(20000, now, 0.015);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(isPerfect ? 1.06 : 0.98, now);
    this.musicGain.gain.setTargetAtTime(0.9, now + 0.04, 0.06);

    this.musicPunchEq.gain.cancelScheduledValues(now);
    this.musicPunchEq.gain.setValueAtTime(isPerfect ? 4.5 : 2.2, now);
    this.musicPunchEq.gain.setTargetAtTime(0, now + 0.03, 0.055);
  }

  /** Beatstar / Magic Tiles "Mute-on-Miss": instantly muffles & ducks the melody on a miss until the next hit! */
  triggerMissMuffle(): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain || !this.musicPunchEq) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setValueAtTime(420, now);
    this.musicFilter.frequency.setTargetAtTime(16000, now + 0.36, 0.14);

    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.28, now);
    this.musicGain.gain.setTargetAtTime(0.9, now + 0.36, 0.14);

    this.musicPunchEq.gain.cancelScheduledValues(now);
    this.musicPunchEq.gain.setValueAtTime(-4, now);
    this.musicPunchEq.gain.setTargetAtTime(0, now + 0.36, 0.12);
  }

  /** Long-hold slider response: holding lifts melody shimmer; letting go early muffles the track! */
  setHoldSustain(holding: boolean): void {
    if (!this.ctx || !this.musicFilter || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.setTargetAtTime(holding ? 20000 : 720, now, 0.04);
    this.musicGain.gain.setTargetAtTime(holding ? 1.02 : 0.45, now, 0.04);
  }

  getDurationSec(): number {
    return this.activeBuffer ? this.activeBuffer.duration : 0;
  }
}
