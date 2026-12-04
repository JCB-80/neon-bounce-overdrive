import { GAME_CONFIG } from '../config/gameConfig';

export class AudioMasterClock {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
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
      src.connect(this.masterGain!);
      const now = ctx.currentTime;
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

  getDurationSec(): number {
    return this.activeBuffer ? this.activeBuffer.duration : 0;
  }
}
