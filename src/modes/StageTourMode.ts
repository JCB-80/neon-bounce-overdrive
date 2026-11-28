import { BUILTIN_TRACKS, type TrackSpec } from '../config/gameConfig';
import type { FftBeatGenerator } from '../audio/FftBeatGenerator';
import type { BeatNode } from '../gameplay/BouncePhysics';

export interface LoadedStage {
  track: TrackSpec;
  buffer: AudioBuffer;
  nodes: BeatNode[];
  isCustomMp3: boolean;
}

export class StageTourMode {
  private readonly bufferCache = new Map<string, AudioBuffer>();

  constructor(private readonly generator: FftBeatGenerator) {}

  getBuiltinTracks(): readonly TrackSpec[] {
    return BUILTIN_TRACKS;
  }

  loadBuiltinStage(ctx: AudioContext, trackId: string): LoadedStage {
    const track = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    let buffer = this.bufferCache.get(track.id);
    if (!buffer) {
      buffer = this.generator.synthesizeOriginalTrack(ctx, track);
      this.bufferCache.set(track.id, buffer);
    }
    const nodes = this.generator.generateProceduralChart(
      track.bpm,
      track.durationSec,
      track.seed,
      track.difficulty
    );
    return { track, buffer, nodes, isCustomMp3: false };
  }

  async loadCustomAudioFile(
    ctx: AudioContext,
    file: File,
    difficulty: 'EASY' | 'NORMAL' | 'HARD' = 'NORMAL'
  ): Promise<LoadedStage> {
    const arrBuf = await file.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arrBuf);
    const nodes = this.generator.generateFromAudioBuffer(buffer, difficulty);
    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 24).toUpperCase();
    const track: TrackSpec = {
      id: `custom_${Date.now()}`,
      title: title || 'MY CUSTOM TRACK',
      artist: 'LOCAL AUDIO · 3-BAND FFT',
      genre: 'Custom MP3/WAV',
      bpm: 128,
      durationSec: buffer.duration,
      difficulty,
      accentHex: 0x22d3ee,
      secondaryHex: 0xf472b6,
      bgHex: 0x060b1c,
      seed: 999,
    };
    return { track, buffer, nodes, isCustomMp3: true };
  }
}
