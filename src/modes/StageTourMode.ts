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
  private readonly recordedTracks = new Map<string, AudioBuffer>();
  private readonly fallbackTracks = new Map<string, AudioBuffer>();

  constructor(private readonly generator: FftBeatGenerator) {}

  getBuiltinTracks(): readonly TrackSpec[] {
    return BUILTIN_TRACKS;
  }

  async loadBuiltinStage(ctx: AudioContext, trackId: string): Promise<LoadedStage> {
    const track = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    // Synthetic audio is only a fallback. Keep trying the recording on later runs.
    let recorded = this.recordedTracks.get(track.id);

    if (!recorded && track.audioUrl) {
      try {
        const resp = await fetch(track.audioUrl);
        if (resp.ok) {
          const arrBuf = await resp.arrayBuffer();
          recorded = await ctx.decodeAudioData(arrBuf);
          this.recordedTracks.set(track.id, recorded);
        }
      } catch {
        // Fallback to procedural synthesizer if offline audio missing
      }
    }

    let buffer = recorded ?? this.fallbackTracks.get(track.id);
    if (!buffer) {
      buffer = this.generator.synthesizeOriginalTrack(ctx, track);
      this.fallbackTracks.set(track.id, buffer);
    }
    const usedRealAudio = Boolean(recorded);

    const effectiveTrack: TrackSpec = usedRealAudio
      ? { ...track, durationSec: buffer.duration }
      : track;

    const nodes = usedRealAudio
      ? this.generator.generateFromAudioBuffer(buffer, track.difficulty)
      : this.generator.generateProceduralChart(
          track.bpm,
          track.durationSec,
          track.seed,
          track.difficulty
        );
    return { track: effectiveTrack, buffer, nodes, isCustomMp3: false };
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
