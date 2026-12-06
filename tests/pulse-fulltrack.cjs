/* Replays the first song with synthetic pointer events through the real input handlers.
 * A Vite response-only hook exposes the running app to this test; production sources are unchanged. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.NEON_PLAYWRIGHT_MODULE || 'I:/Projects/JoganeSmartFarm/node_modules/playwright');

const phase = process.env.NEON_FULL_PHASE;
assert(['before', 'after'].includes(phase), 'invalid NEON_FULL_PHASE');
const root = process.env.NEON_QA_OUTPUT_ROOT || 'F:/ChatGPT_Work/2026-10-28/neon-bounce-playfeel-android-20261206';
const output = path.join(root, `full-${phase}`);
fs.mkdirSync(output, { recursive: true });

async function main() {
  const vite = await import(pathToFileURL(path.resolve('node_modules/vite/dist/node/index.js')).href);
  const server = await vite.createServer({ root: process.cwd(), server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.NEON_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const report = { phase, browser: browser.version(), profile: { width: 360, height: 780, dpr: 1 }, errors: [] };
  let page;
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    page = await context.newPage();
    page.on('pageerror', (error) => report.errors.push(String(error)));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
      return route.continue();
    });
    await page.route('**/src/main.ts', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      const needle = 'new NeonBounceSekaiApp();';
      assert.equal(body.split(needle).length, 2, 'test-only app observation hook not found');
      const headers = { ...response.headers() };
      delete headers['content-length'];
      await route.fulfill({ response, headers, body: body.replace(needle, 'window.__neonQaApp = new NeonBounceSekaiApp();') });
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#nb-play-btn').waitFor({ state: 'visible', timeout: 30000 });
    await page.locator('#nb-play-btn').click();
    await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible', timeout: 60000 });
    await page.evaluate(() => {
      const app = window.__neonQaApp;
      const stageEl = document.querySelector('#stage-frame');
      const notes = app.activeStage.notes;
      const pending = new Set();
      const holds = new Map();
      const data = window.__fullTrack = { inputs: [], judgments: [], drift: [], blocked: 0, startedAt: performance.now() };
      app.bus.on('landing:judged', (event) => data.judgments.push({ ...event, at: app.clock.getSongTimeSec() }));
      app.bus.on('shield:blocked', () => { data.blocked++; });
      const send = (type, lane, pointerId, dy = 0) => {
        const box = stageEl.getBoundingClientRect();
        stageEl.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: 'touch',
          isPrimary: pointerId === 101, clientX: box.left + box.width * (lane + 0.5) / 3,
          clientY: box.top + box.height * 0.80 + dy, buttons: type === 'pointerup' ? 0 : 1 }));
      };
      let frame = 0;
      const step = () => {
        if (!app.fsm.isPlaying()) return;
        const now = app.clock.getSongTimeSec();
        const ctx = app.clock.ctx;
        if (++frame % 12 === 0 && ctx) {
          const audio = (ctx.currentTime - app.clock.startAudioTime) * app.clock.playbackRate - app.clock.syncOffsetSec;
          data.drift.push({ song: now, deltaMs: (now - audio) * 1000, audioState: ctx.state });
        }
        for (const [id, hold] of holds) {
          if (now >= hold.end - 0.025) { send('pointerup', hold.lane, id); holds.delete(id); }
        }
        for (const note of notes) {
          if (pending.has(note.id) || note.missed || note.hit || note.timeSec - now > 0.034) continue;
          pending.add(note.id);
          const id = 100 + note.id;
          const startJudgments = data.judgments.length;
          send('pointerdown', note.lane, id);
          if (note.kind === 'FLICK' && !note.hit) send('pointermove', note.lane, id, -30);
          if (note.kind === 'HOLD' && note.holding) holds.set(id, { lane: note.lane, end: note.endTimeSec });
          else send('pointerup', note.lane, id);
          data.inputs.push({ id: note.id, lane: note.lane, kind: note.kind, target: note.timeSec,
            at: now, deltaMs: (now - note.timeSec) * 1000, judged: data.judgments.length > startJudgments });
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    for (const [fraction, label] of [[0.10, 'early'], [0.50, 'middle'], [0.78, 'late']]) {
      await page.waitForFunction((f) => {
        const app = window.__neonQaApp;
        return !app.fsm.isPlaying() || app.clock.getSongTimeSec() / app.activeStage.buffer.duration >= f;
      }, fraction, { timeout: 120000 });
      if (!await page.evaluate(() => window.__neonQaApp.fsm.isPlaying())) {
        throw new Error(`Playback stopped before the ${label} capture`);
      }
      await page.screenshot({ path: path.join(output, `${label}.png`) });
    }
    await page.waitForFunction(() => document.querySelector('#nb-res-retry') || document.querySelector('#nb-revive-stop'), null, { timeout: 120000 });
    if (await page.locator('#nb-revive-stop').isVisible()) {
      await page.screenshot({ path: path.join(output, 'unexpected-failure.png') });
      throw new Error('synthetic pointer replay failed before song end');
    }
    await page.screenshot({ path: path.join(output, 'result.png') });
    report.resultText = await page.locator('#nb-res-retry').locator('..').locator('..').innerText();
    report.details = await page.evaluate(() => {
      const app = window.__neonQaApp;
      const buffer = app.activeStage.buffer;
      const samples = buffer.getChannelData(0);
      const buckets = [];
      for (let start = 0; start < buffer.duration; start += 4) {
        let power = 0, count = 0;
        for (let i = Math.floor(start * buffer.sampleRate); i < Math.min(samples.length, Math.floor((start + 4) * buffer.sampleRate)); i += 32) {
          power += samples[i] * samples[i]; count++;
        }
        buckets.push({ start, end: Math.min(start + 4, buffer.duration), rms: Math.sqrt(power / Math.max(1, count)) });
      }
      return { duration: buffer.duration, sampleRate: buffer.sampleRate, notes: app.activeStage.notes.map(({ id, lane, timeSec, endTimeSec, kind, chordCount, hit, missed }) => ({ id, lane, timeSec, endTimeSec, kind, chordCount, hit, missed })),
        ...window.__fullTrack, rmsBuckets: buckets };
    });
    assert.match(report.resultText, /LIVE CLEAR|FULL COMBO|ALL PERFECT/);
    assert.equal(report.errors.length, 0, report.errors.join('\n'));
    assert(report.details.inputs.length > 0 && report.details.duration > 1);
    assert(report.details.drift.every((sample) => sample.audioState === 'running'));
    report.passed = true;
    console.log(`${phase}: first song finished using ${report.details.inputs.length} synthetic pointer inputs`);
    await context.close();
  } catch (error) {
    report.failure = String(error);
    if (page && !page.isClosed()) {
      try {
        report.failureState = await page.evaluate(() => {
          const app = window.__neonQaApp;
          const data = window.__fullTrack;
          return { state: app?.fsm.state, songTimeSec: app?.clock.getSongTimeSec(),
            audioState: app?.clock.ctx?.state, durationSec: app?.activeStage?.buffer.duration,
            inputs: data?.inputs, judgments: data?.judgments, drift: data?.drift,
            visibleFailure: document.querySelector('#nb-failure-reason')?.textContent || null };
        });
        await page.screenshot({ path: path.join(output, 'failure-state.png') });
      } catch (captureError) { report.captureError = String(captureError); }
    }
    throw error;
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    await browser.close();
    await server.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
