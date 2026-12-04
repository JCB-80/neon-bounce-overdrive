import type { AudioMasterClock } from '../core/AudioMasterClock';
import type { JudgeGrade } from '../gameplay/LandingJudge';

export class SfxSynthesizer {
  constructor(private readonly clock: AudioMasterClock) {}

  playLanding(grade: JudgeGrade, _combo: number, isSpring: boolean): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const dest = this.clock.getMasterGain();

    // Subtle percussive accents only — never drown out the real music with loud electronic beeps!
    if (grade === 'MISS') {
      this.tone(ctx, dest, 140, 68, 0.14, 'triangle', 0.08, t);
      return;
    }

    if (isSpring) {
      this.tone(ctx, dest, 280, 560, 0.11, 'sine', 0.06, t);
      return;
    }

    if (grade === 'PERFECT') {
      this.tone(ctx, dest, 180, 95, 0.035, 'sine', 0.045, t);
    } else if (grade === 'GREAT') {
      this.tone(ctx, dest, 150, 85, 0.03, 'sine', 0.032, t);
    } else if (grade === 'SPARK_SAVE') {
      this.tone(ctx, dest, 220, 140, 0.045, 'triangle', 0.035, t);
    }
  }

  playGlitch(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    this.tone(ctx, this.clock.getMasterGain(), 130, 72, 0.1, 'triangle', 0.075, t);
  }

  playCalibTick(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    this.tone(ctx, this.clock.getMasterGain(), 880, 880, 0.04, 'sine', 0.16, ctx.currentTime);
  }

  playFeverStart(): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const dest = this.clock.getMasterGain();
    [523.25, 659.25, 783.99].forEach((f, idx) => {
      this.tone(ctx, dest, f, f * 1.02, 0.11, 'sine', 0.05, t + idx * 0.04);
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
