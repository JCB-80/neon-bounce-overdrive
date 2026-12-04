import type { HitSoundPackId } from '../config/gameConfig';
import type { AudioMasterClock } from '../core/AudioMasterClock';
import type { JudgeGrade } from '../gameplay/LandingJudge';

export class SfxSynthesizer {
  private soundPack: HitSoundPackId = 'piano_soft';

  constructor(private readonly clock: AudioMasterClock) {}

  setSoundPack(pack: HitSoundPackId): void {
    this.soundPack = pack;
  }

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
      this.tone(ctx, dest, noteHz, noteHz * 2, 0.14, 'sine', 0.06, t);
      return;
    }

    const vol = grade === 'PERFECT' ? 1.0 : 0.65;
    if (this.soundPack === 'mech_blue') {
      // Crisp mechanical blue-switch click + thock!
      this.tone(ctx, dest, 2600, 1100, 0.018, 'square', 0.045 * vol, t);
      this.tone(ctx, dest, 240, 120, 0.032, 'triangle', 0.055 * vol, t + 0.005);
      return;
    }
    if (this.soundPack === 'arcade_tamb') {
      // Bright arcade tambourine shimmer snap!
      this.tone(ctx, dest, 3400, 5200, 0.038, 'triangle', 0.042 * vol, t);
      this.tone(ctx, dest, 1600, 2400, 0.025, 'sine', 0.048 * vol, t);
      return;
    }
    if (this.soundPack === 'taiko_drum') {
      // Punchy resonant Japanese Taiko drum thump (Don / Ka)!
      const isOuter = laneIdx !== 2;
      if (isOuter) {
        this.tone(ctx, dest, 195, 72, 0.085, 'sine', 0.095 * vol, t);
        this.tone(ctx, dest, 420, 180, 0.035, 'triangle', 0.045 * vol, t);
      } else {
        this.tone(ctx, dest, 920, 480, 0.032, 'triangle', 0.065 * vol, t);
      }
      return;
    }

    // Default: Soft musical electric-piano harmonic
    if (grade === 'PERFECT') {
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
