export interface ServerRankRow {
  rank: number;
  userId: string;
  name: string;
  score: number;
  isMe: boolean;
}

export interface ServerRankSnapshot {
  serverSynced: boolean;
  totalPlayers: number;
  trackId: string;
  myTrackRank: number;
  myTrackScore: number;
  myTotalRank: number;
  myTotalScore: number;
  trackTop10: ServerRankRow[];
  totalTop10: ServerRankRow[];
}

export class ServerRankClient {
  private lastSnapshot: ServerRankSnapshot | null = null;

  getCached(): ServerRankSnapshot | null {
    return this.lastSnapshot;
  }

  async fetchRank(trackId: string, userId: string, nickname: string): Promise<ServerRankSnapshot | null> {
    try {
      const params = new URLSearchParams({ trackId, userId, nickname });
      const resp = await fetch(`/api/leaderboard?${params.toString()}`, { cache: 'no-store' });
      if (!resp.ok) return null;
      const data = (await resp.json()) as ServerRankSnapshot & { ok?: boolean };
      if (!data.ok) return null;
      this.lastSnapshot = data;
      return data;
    } catch {
      return null;
    }
  }

  async submitScore(trackId: string, userId: string, nickname: string, score: number): Promise<void> {
    try {
      await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId, userId, nickname, score }),
      });
      await this.fetchRank(trackId, userId, nickname);
    } catch {
      // offline fallback handled gracefully
    }
  }
}
