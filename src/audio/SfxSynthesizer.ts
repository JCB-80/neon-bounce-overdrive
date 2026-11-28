import type { AudioMasterClock } from '../core/AudioMasterClock';
import type { JudgeGrade } from '../gameplay/LandingJudge';

export class SfxSynthesizer {
  constructor(private readonly clock: AudioMasterClock) {}

  playLanding(grade: JudgeGrade, combo: number, isSpring: boolean): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const dest = this.clock.getMasterGain();

    if (grade === 'MISS') {
      this.tone(ctx, dest, 180, 75, 0.24, 'sawtooth', 0.16, t);
      return;
    }

    if (isSpring) {
      this.tone(ctx, dest, 320, 960, 0.22, 'triangle', 0.22, t);
      this.tone(ctx, dest, 640, 1280, 0.16, 'sine', 0.14, t + 0.04);
      return;
    }

    const scaleBoost = Math.min(12, combo) * 28;
    if (grade === 'PERFECT') {
      this.tone(ctx, dest, 520 + scaleBoost, 780 + scaleBoost, 0.09, 'triangle', 0.18, t);
      this.tone(ctx, dest, 1040 + scaleBoost, 1320 + scaleBoost, 0.07, 'sine', 0.11, t + 0.015);
    } else if (grade === 'GREAT') {
      this.tone(ctx, dest, 420 + scaleBoost * 0.5, 520 + scaleBoost * 0.5, 0.075, 'sine', 0.13, t);
    } else if (grade === 'SPARK_SAVE') {
      this.tone(ctx, dest, 340, 620, 0.11, 'square', 0.11, t);
    }
  }

  playGlitch(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(ctx, this.clock.getMasterGain(), 150, 95, 0.14, 'sawtooth', 0.16, t);
  }

  playCalibTick(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    this.tone(ctx, this.clock.getMasterGain(), 880, 880, 0.045, 'sine', 0.24, ctx.currentTime);
  }

  playFeverStart(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const dest = this.clock.getMasterGain();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(ctx, dest, f, f * 1.05, 0.18, 'triangle', 0.14, t + idx * 0.045);
    });
  }

  private tone(
    ctx: AudioContext,
    dest: AudioNode,
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    startAt: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, startAt);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), startAt + dur);
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(vol, startAt + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startAt);
    osc.stop(startAt + dur + 0.02);
  }
}
