import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 18890);
const HOST = process.env.HOST || '127.0.0.1';
const DATA_PATH = resolve(process.env.DATA_PATH || resolve(__dirname, 'data/leaderboard-store.json'));
const MAX_SCORE = 5_000_000;
const MAX_BODY_BYTES = 16 * 1024;

const SEED_PLAYERS = [
  { userId: 'SEED_01', nickname: 'PULSELANE_GOD', trackScores: { st01_funky_overdrive: 168000, st11_lyria_throttle: 315000, st20_vivaldi_storm: 745000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_02', nickname: 'NEO_PHANTOM', trackScores: { st01_funky_overdrive: 145000, st11_lyria_throttle: 282000, st20_vivaldi_storm: 660000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_03', nickname: 'SEOUL_ACE', trackScores: { st01_funky_overdrive: 122000, st11_lyria_throttle: 245000, st20_vivaldi_storm: 540000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_04', nickname: 'PULSE_MASTER', trackScores: { st01_funky_overdrive: 98000, st11_lyria_throttle: 198000, st20_vivaldi_storm: 430000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_05', nickname: 'CYBER_VALKYRIE', trackScores: { st01_funky_overdrive: 78000, st11_lyria_throttle: 162000, st20_vivaldi_storm: 335000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_06', nickname: 'DRIFT_K9', trackScores: { st01_funky_overdrive: 59000, st11_lyria_throttle: 128000, st20_vivaldi_storm: 240000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_07', nickname: 'STARLIGHT_07', trackScores: { st01_funky_overdrive: 42000, st11_lyria_throttle: 92000, st20_vivaldi_storm: 165000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_08', nickname: 'BEAT_RUNNER', trackScores: { st01_funky_overdrive: 28000, st11_lyria_throttle: 58000, st20_vivaldi_storm: 95000 }, updatedAt: '2026-12-01T00:00:00Z' },
  { userId: 'SEED_09', nickname: 'ROOKIE_X', trackScores: { st01_funky_overdrive: 14000, st11_lyria_throttle: 26000, st20_vivaldi_storm: 42000 }, updatedAt: '2026-12-01T00:00:00Z' },
];

let players = loadPlayers();

function loadPlayers() {
  try {
    if (existsSync(DATA_PATH)) {
      const parsed = JSON.parse(readFileSync(DATA_PATH, 'utf8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (err) {
    console.error('[PulseLaneRank] failed to read store, using seed:', err);
  }
  const initial = JSON.parse(JSON.stringify(SEED_PLAYERS));
  savePlayers(initial);
  return initial;
}

function savePlayers(list) {
  mkdirSync(dirname(DATA_PATH), { recursive: true });
  const tmp = `${DATA_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  renameSync(tmp, DATA_PATH);
}

function totalOf(p) {
  return Object.values(p.trackScores || {}).reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res, status, obj) {
  setCors(res);
  res.statusCode = status;
  res.end(JSON.stringify(obj));
}

const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    setCors(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (pathname === '/health' || pathname === '/') {
    sendJson(res, 200, {
      ok: true,
      service: 'pulselane-rank-server',
      players: players.length,
      uptimeSec: Math.floor(process.uptime()),
    });
    return;
  }

  if (pathname === '/api/leaderboard') {
    if (req.method === 'GET') {
      const trackId = (url.searchParams.get('trackId') || 'st01_funky_overdrive').slice(0, 64);
      const userId = (url.searchParams.get('userId') || '').trim().slice(0, 64);
      const nickname = (url.searchParams.get('nickname') || 'GUEST').trim().slice(0, 20) || 'GUEST';

      const view = players.slice();
      if (userId && !view.some((p) => p.userId === userId)) {
        view.push({ userId, nickname, trackScores: {}, updatedAt: new Date().toISOString() });
      }

      const trackSorted = view
        .map((p) => ({
          userId: p.userId,
          name: p.nickname,
          score: (p.trackScores && p.trackScores[trackId]) || 0,
          isMe: p.userId === userId,
        }))
        .sort((a, b) => b.score - a.score);

      const totalSorted = view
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

      sendJson(res, 200, {
        ok: true,
        serverSynced: true,
        totalPlayers: view.length,
        trackId,
        myTrackRank,
        myTrackScore,
        myTotalRank,
        myTotalScore,
        trackTop10: trackSorted.slice(0, 10).map((r, i) => ({ ...r, rank: i + 1 })),
        totalTop10: totalSorted.slice(0, 10).map((r, i) => ({ ...r, rank: i + 1 })),
      });
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      let size = 0;
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size <= MAX_BODY_BYTES) body += chunk.toString('utf8');
      });
      req.on('end', () => {
        if (size > MAX_BODY_BYTES) {
          sendJson(res, 413, { ok: false, error: 'payload_too_large' });
          return;
        }
        try {
          const payload = JSON.parse(body);
          const userId = String(payload.userId || '').trim().slice(0, 64);
          const nickname = (String(payload.nickname || 'PLAYER').trim().slice(0, 20)) || 'PLAYER';
          const trackId = String(payload.trackId || '').trim().slice(0, 64);
          const score = Math.min(MAX_SCORE, Math.max(0, Math.floor(Number(payload.score) || 0)));
          if (!userId || !trackId) {
            sendJson(res, 400, { ok: false, error: 'missing_fields' });
            return;
          }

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
          sendJson(res, 200, {
            ok: true,
            totalPlayers: players.length,
            myTrackRank: trackSorted.findIndex((p) => p.userId === userId) + 1,
            myTotalRank: totalSorted.findIndex((p) => p.userId === userId) + 1,
          });
        } catch {
          sendJson(res, 400, { ok: false, error: 'invalid_json' });
        }
      });
      return;
    }

    sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'not_found' });
});

server.listen(PORT, HOST, () => {
  console.log(`[PulseLaneRank] listening on http://${HOST}:${PORT} (players=${players.length}, store=${DATA_PATH})`);
});
