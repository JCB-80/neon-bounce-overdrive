import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

interface StoredScore {
  userId: string;
  nickname: string;
  trackScores: Record<string, number>;
  updatedAt: string;
}

const SEED_PLAYERS: StoredScore[] = [
  { userId: 'SEED_01', nickname: 'SEKAI_GOD_KR', trackScores: { st01_funky_overdrive: 168000, st11_lyria_throttle: 315000, st20_vivaldi_storm: 745000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_02', nickname: 'NEO_PHANTOM', trackScores: { st01_funky_overdrive: 145000, st11_lyria_throttle: 282000, st20_vivaldi_storm: 660000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_03', nickname: 'SEOUL_ACE', trackScores: { st01_funky_overdrive: 122000, st11_lyria_throttle: 245000, st20_vivaldi_storm: 540000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_04', nickname: 'PULSE_MASTER', trackScores: { st01_funky_overdrive: 98000, st11_lyria_throttle: 198000, st20_vivaldi_storm: 430000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_05', nickname: 'CYBER_VALKYRIE', trackScores: { st01_funky_overdrive: 78000, st11_lyria_throttle: 162000, st20_vivaldi_storm: 335000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_06', nickname: 'DRIFT_K9', trackScores: { st01_funky_overdrive: 59000, st11_lyria_throttle: 128000, st20_vivaldi_storm: 240000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_07', nickname: 'STARLIGHT_07', trackScores: { st01_funky_overdrive: 42000, st11_lyria_throttle: 92000, st20_vivaldi_storm: 165000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_08', nickname: 'BEAT_RUNNER', trackScores: { st01_funky_overdrive: 28000, st11_lyria_throttle: 58000, st20_vivaldi_storm: 95000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_09', nickname: 'ROOKIE_X', trackScores: { st01_funky_overdrive: 14000, st11_lyria_throttle: 26000, st20_vivaldi_storm: 42000 }, updatedAt: '2026-12-01T00:00:00Z' },
];

function leaderboardServerPlugin(): Plugin {
  const storePath = resolve(__dirname, 'server/leaderboard-store.json');

  const loadPlayers = (): StoredScore[] => {
    try {
      if (existsSync(storePath)) {
        const parsed = JSON.parse(readFileSync(storePath, 'utf8')) as StoredScore[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to seed
    }
    mkdirSync(dirname(storePath), { recursive: true });
    writeFileSync(storePath, JSON.stringify(SEED_PLAYERS, null, 2), 'utf8');
    return JSON.parse(JSON.stringify(SEED_PLAYERS)) as StoredScore[];
  };

  const savePlayers = (list: StoredScore[]) => {
    mkdirSync(dirname(storePath), { recursive: true });
    writeFileSync(storePath, JSON.stringify(list, null, 2), 'utf8');
  };

  const totalOf = (p: StoredScore) =>
    Object.values(p.trackScores).reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);

  return {
    name: 'pulse-stage-leaderboard-api',
    configureServer(server) {
      server.middlewares.use('/api/leaderboard', (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method === 'GET') {
          const url = new URL(req.url || '/', 'http://127.0.0.1');
          const trackId = url.searchParams.get('trackId') || 'st01_funky_overdrive';
          const userId = url.searchParams.get('userId') || '';
          const nickname = url.searchParams.get('nickname') || 'GUEST';

          const players = loadPlayers();
          if (userId && !players.some((p) => p.userId === userId)) {
            players.push({ userId, nickname, trackScores: {}, updatedAt: new Date().toISOString() });
          }

          const trackSorted = [...players]
            .map((p) => ({
              userId: p.userId,
              name: p.nickname,
              score: p.trackScores[trackId] || 0,
              isMe: p.userId === userId,
            }))
            .sort((a, b) => b.score - a.score);

          const totalSorted = [...players]
            .map((p) => ({
              userId: p.userId,
              name: p.nickname,
              score: totalOf(p),
              isMe: p.userId === userId,
            }))
            .sort((a, b) => b.score - a.score);

          const myTrackRank = Math.max(1, trackSorted.findIndex((r) => r.isMe) + 1);
          const myTrackScore = trackSorted.find((r) => r.isMe)?.score || 0;
          const myTotalRank = Math.max(1, totalSorted.findIndex((r) => r.isMe) + 1);
          const myTotalScore = totalSorted.find((r) => r.isMe)?.score || 0;

          res.end(
            JSON.stringify({
              ok: true,
              serverSynced: true,
              totalPlayers: players.length,
              trackId,
              myTrackRank,
              myTrackScore,
              myTotalRank,
              myTotalScore,
              trackTop10: trackSorted.slice(0, 10).map((r, i) => ({ ...r, rank: i + 1 })),
              totalTop10: totalSorted.slice(0, 10).map((r, i) => ({ ...r, rank: i + 1 })),
            })
          );
          return;
        }

        if (req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => {
            body += String(chunk);
          });
          req.on('end', () => {
            try {
              const payload = JSON.parse(body) as {
                userId?: string;
                nickname?: string;
                trackId?: string;
                score?: number;
              };
              const userId = String(payload.userId || '').trim();
              const nickname = String(payload.nickname || 'PLAYER').trim().slice(0, 20);
              const trackId = String(payload.trackId || '').trim();
              const score = Math.max(0, Math.floor(Number(payload.score) || 0));
              if (!userId || !trackId) {
                res.statusCode = 400;
                res.end(JSON.stringify({ ok: false, error: 'missing_fields' }));
                return;
              }

              const players = loadPlayers();
              let entry = players.find((p) => p.userId === userId);
              if (!entry) {
                entry = { userId, nickname, trackScores: {}, updatedAt: new Date().toISOString() };
                players.push(entry);
              } else {
                entry.nickname = nickname;
              }
              if (score > (entry.trackScores[trackId] || 0)) {
                entry.trackScores[trackId] = score;
                entry.updatedAt = new Date().toISOString();
              }
              savePlayers(players);

              const totalSorted = [...players].sort((a, b) => totalOf(b) - totalOf(a));
              const trackSorted = [...players].sort(
                (a, b) => (b.trackScores[trackId] || 0) - (a.trackScores[trackId] || 0)
              );
              res.end(
                JSON.stringify({
                  ok: true,
                  totalPlayers: players.length,
                  myTrackRank: trackSorted.findIndex((p) => p.userId === userId) + 1,
                  myTotalRank: totalSorted.findIndex((p) => p.userId === userId) + 1,
                })
              );
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
            }
          });
          return;
        }

        res.statusCode = 405;
        res.end(JSON.stringify({ ok: false }));
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [leaderboardServerPlugin()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
  },
});
