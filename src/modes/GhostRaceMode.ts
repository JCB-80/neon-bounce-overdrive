import type { BeatNode } from '../gameplay/BouncePhysics';

export interface GhostSample {
  t: number;
  x: number;
  score: number;
}

export interface GhostRival {
  name: string;
  country: string;
  mmr: number;
  samples: GhostSample[];
}

export class GhostRaceMode {
  private rival: GhostRival | null = null;
  private recordedSamples: GhostSample[] = [];
  private lastRecordTime = -1;

  prepareRival(nodes: readonly BeatNode[], savedGhost: GhostSample[] | null): GhostRival {
    this.recordedSamples = [];
    this.lastRecordTime = -1;

    if (savedGhost && savedGhost.length > 10) {
      this.rival = { name: 'MY BEST GHOST', country: '🇰🇷', mmr: 1450, samples: savedGhost };
      return this.rival;
    }

    // Synthesize a realistic asynchronous MMR-matched rival trace
    const names = [
      ['KAI_BEATS', '🇰🇷'],
      ['SORA_PULSE', '🇯🇵'],
      ['NOVA_DROP', '🇺🇸'],
      ['LUNA_SYNC', '🇫🇷'],
    ];
    const [name, country] = names[nodes.length % names.length];
    const samples: GhostSample[] = [];
    let score = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const jitter = Math.sin(i * 1.7) * 0.22;
      score += i > 0 ? (i % 4 === 0 ? 150 : 100) : 0;
      samples.push({ t: n.timeSec, x: n.xPos + jitter, score });
    }
    this.rival = { name, country, mmr: 1280, samples };
    return this.rival;
  }

  recordPlayerSample(songTimeSec: number, x: number, score: number): void {
    if (songTimeSec - this.lastRecordTime >= 0.15) {
      this.lastRecordTime = songTimeSec;
      this.recordedSamples.push({ t: +songTimeSec.toFixed(2), x: +x.toFixed(2), score });
    }
  }

  getRecordedSamples(): GhostSample[] {
    return this.recordedSamples;
  }

  sampleRivalAt(songTimeSec: number): { x: number; score: number } | null {
    if (!this.rival || this.rival.samples.length === 0) return null;
    const list = this.rival.samples;
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].t <= songTimeSec) lo = mid;
      else hi = mid - 1;
    }
    const a = list[lo];
    const b = list[Math.min(list.length - 1, lo + 1)];
    const span = Math.max(0.001, b.t - a.t);
    const f = Math.max(0, Math.min(1, (songTimeSec - a.t) / span));
    return {
      x: a.x + (b.x - a.x) * f,
      score: Math.round(a.score + (b.score - a.score) * f),
    };
  }

  getRival(): GhostRival | null {
    return this.rival;
  }
}
