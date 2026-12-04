import type { AudioMasterClock } from '../core/AudioMasterClock';
import type { JudgeGrade } from '../gameplay/LandingJudge';

export class SfxSynthesizer {
  constructor(private readonly clock: AudioMasterClock) {}

  private readonly pentatonicHz = [261.63, 293.66, 329.63, 392.0, 440.0];

  playLanding(grade: JudgeGrade, _combo: number, isSpring: boolean, laneIdx = 2): void {
    const ctx = this.clock.getContext();
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const dest = this.clock.getMasterGain();
    const noteHz = this.pentatonicHz[Math.max(0, Math.min(4, laneIdx))] ?? 329.63;

    if (grade === 'MISS') {
      this.tone(ctx, dest, 140, 68, 0.14, 'triangle', 0.075, t);
      return;
    }

    if (isSpring) {
      // Rising octave chord chime on 3D jump ramp launch
      this.tone(ctx, dest, noteHz, noteHz * 2, 0.14, 'sine', 0.055, t);
      return;
    }

    if (grade === 'PERFECT') {
      // Soft musical electric-piano/marimba key harmonic matching left-to-right pitch lane!
      this.tone(ctx, dest, noteHz * 2, noteHz * 2, 0.085, 'sine', 0.052, t);
      this.tone(ctx, dest, noteHz, noteHz * 0.98, 0.05, 'triangle', 0.032, t);
    } else if (grade === 'GREAT') {
      this.tone(ctx, dest, noteHz * 2, noteHz * 2, 0.06, 'sine', 0.032, t);
    } else if (grade === 'SPARK_SAVE') {
      this.tone(ctx, dest, noteHz * 1.5, noteHz * 1.2, 0.05, 'triangle', 0.03, t);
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
