/* Headless, local-only PULSE STAGE entry-point replay. Never contacts the live rank service.
 * NEON_PLAYWRIGHT_MODULE, NEON_CHROME_EXECUTABLE and NEON_QA_OUTPUT_ROOT can override
 * this PC's installed dependencies and evidence folder. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.NEON_PLAYWRIGHT_MODULE || 'I:/Projects/JoganeSmartFarm/node_modules/playwright');

const phase = process.env.NEON_QA_PHASE;
assert(['before', 'after'].includes(phase), 'NEON_QA_PHASE must be before or after');
const reasonCheck = process.env.NEON_QA_REQUIRE_REASON === '1';
const laneLabelCheck = process.env.NEON_QA_REQUIRE_LANE_LABELS === '1';
const runName = phase === 'before' && reasonCheck ? 'before-reason-check'
  : phase === 'after' && process.env.NEON_QA_VARIANT === 'final' ? 'after-final' : phase;
const outputRoot = process.env.NEON_QA_OUTPUT_ROOT || 'F:/ChatGPT_Work/2026-10-28/neon-bounce-pulse-20261206';
const output = path.join(outputRoot, runName);
fs.mkdirSync(output, { recursive: true });
const profiles = [
  { name: 's22', width: 360, height: 780 },
  { name: 'folded', width: 360, height: 840 },
  { name: 'unfolded', width: 720, height: 800 },
].filter((profile) => !process.env.NEON_QA_PROFILE || profile.name === process.env.NEON_QA_PROFILE);
assert(profiles.length > 0, 'unknown NEON_QA_PROFILE');

async function main() {
  const vite = await import(pathToFileURL(path.resolve('node_modules/vite/dist/node/index.js')).href);
  const server = await vite.createServer({
    root: process.cwd(),
    server: { host: '127.0.0.1', port: 0, strictPort: false },
    logLevel: 'error',
  });
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch({
    executablePath: process.env.NEON_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    args: ['--disable-background-timer-throttling'],
  });
  const report = { phase, origin: 'isolated loopback server', browser: browser.version(), profiles: [] };
  try {
    for (const profile of profiles) {
      const result = { ...profile, errors: [], screenshots: [], feedback: [] };
      report.profiles.push(result);
      const context = await browser.newContext({
        viewport: { width: profile.width, height: profile.height },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
        locale: 'ko-KR',
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      if (laneLabelCheck) await page.addInitScript(() => {
        window.__laneLabelPositions = {};
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
          const key = String(text).match(/ · ([JKL])$/)?.[1];
          if (this.canvas.id === 'gl-canvas' && key) {
            const transform = this.getTransform();
            const sx = this.canvas.clientWidth / this.canvas.width;
            const sy = this.canvas.clientHeight / this.canvas.height;
            const metric = this.measureText(String(text));
            window.__laneLabelPositions[key] = {
              x: (transform.a * x + transform.c * y + transform.e) * sx,
              y: (transform.b * x + transform.d * y + transform.f) * sy,
              width: this.canvas.clientWidth, height: this.canvas.clientHeight,
              ascent: metric.actualBoundingBoxAscent, descent: metric.actualBoundingBoxDescent,
            };
          }
          return original.call(this, text, x, y, ...rest);
        };
      });
      page.on('pageerror', (error) => result.errors.push(String(error)));
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname.startsWith('/api/leaderboard')) return route.abort();
        if (url.origin !== origin) return route.abort();
        return route.continue();
      });
      const capture = async (name) => {
        const filename = `${profile.name}-${name}.png`;
        await page.screenshot({ path: path.join(output, filename), animations: 'disabled' });
        result.screenshots.push(filename);
      };
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.locator('#nb-play-btn').waitFor({ state: 'visible', timeout: 30000 });
      result.feedbackRules = await page.evaluate(async () => {
        const { explainRejectedPress, judgeFeedback } = await import('/src/gameplay/InputFeedback.ts');
        const { evaluateSekaiTiming } = await import('/src/gameplay/SekaiChart.ts');
        const note = { id: 0, lane: 1, timeSec: 1, endTimeSec: 1, kind: 'TAP', chordCount: 1,
          hit: false, missed: false, holding: false, holdCompleted: false, lastTickSec: 1 };
        return {
          early: explainRejectedPress([note], 1, 0.80),
          late: explainRejectedPress([note], 1, 1.20),
          otherLane: explainRejectedPress([note], 0, 1),
          accepted: explainRejectedPress([note], 1, 1),
          missed: judgeFeedback('MISS', 'LATE', 'UNPLAYED'),
          released: judgeFeedback('MISS', 'FAST', 'HOLD_RELEASE'),
          timing: [48, 49, 88, 89, 118, 119, 150, 151].map((n) => evaluateSekaiTiming(n).grade),
        };
      });
      assert.deepEqual(result.feedbackRules, {
        early: 'FAST', late: 'LATE', otherLane: 'WRONG_LANE', accepted: null,
        missed: '노트 놓침', released: '너무 일찍 뗌',
        timing: ['PERFECT', 'GREAT', 'GREAT', 'GOOD', 'GOOD', 'BAD', 'BAD', 'MISS'],
      });
      if (phase === 'after') {
        result.failureHints = await page.evaluate(async () => {
          const { failureHint } = await import('/src/gameplay/InputFeedback.ts');
          return ['FAST', 'LATE', 'UNPLAYED', 'HOLD_RELEASE']
            .map((cause) => failureHint(cause));
        });
        assert.match(result.failureHints[0], /빨랐/);
        assert.match(result.failureHints[1], /늦었/);
        assert.match(result.failureHints[2], /놓쳤/);
        assert.match(result.failureHints[3], /일찍 뗐/);
      }
      await page.evaluate(() => {
        window.__judgeHistory = [];
        const judge = document.querySelector('#nb-judge');
        new MutationObserver(() => {
          const text = judge.textContent.trim();
          if (!text || window.__judgeHistory.at(-1)?.text === text) return;
          const range = document.createRange();
          range.selectNodeContents(judge);
          const rects = [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
          const shield = document.querySelector('#nb-shield-pill');
          window.__judgeHistory.push({ text, at: performance.now(), rects,
            shieldHidden: shield.classList.contains('nb-hidden'), shieldText: shield.textContent.trim(),
            width: judge.clientWidth, scrollWidth: judge.scrollWidth });
        }).observe(judge, { childList: true, characterData: true, subtree: true });
      });
      await capture('lobby');
      result.lobbyControls = await page.locator('.nb-tab, .nb-cta-row .nb-btn').evaluateAll((buttons) => buttons.map((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        return { text: button.textContent.trim(), width: button.clientWidth, scrollWidth: button.scrollWidth,
          whiteSpace: getComputedStyle(button).whiteSpace,
          rows: [...new Set([...range.getClientRects()].map((r) => Math.round(r.y)))] };
      }));
      if (phase === 'after') for (const control of result.lobbyControls) {
        assert.equal(control.whiteSpace, 'nowrap', `${control.text}: label can wrap`);
        assert(control.scrollWidth <= control.width + 1, `${control.text}: label overflows`);
        assert(control.rows.length <= 1, `${control.text}: label spans lines`);
      }
      await page.locator('#nb-play-btn').click();
      await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible', timeout: 60000 });
      await capture('start');
      if (laneLabelCheck) {
        await page.waitForFunction(() => Object.keys(window.__laneLabelPositions).length === 3, null, { timeout: 10000 });
        result.laneLabels = await page.evaluate(() => window.__laneLabelPositions);
        for (const [key, label] of Object.entries(result.laneLabels)) {
          assert(label.x >= 0 && label.x <= label.width && label.y + label.descent <= label.height,
            `${key} lane label is outside the visible canvas: ${JSON.stringify(label)}`);
        }
      }
      try {
        await page.waitForFunction(() => document.querySelector('#nb-judge').textContent.includes('방어'), null, { timeout: 12000 });
        await capture('shield');
      } catch { result.shieldScreenshot = 'popup not observed in capture window'; }
      const box = await page.locator('#stage-frame').boundingBox();
      assert(box && box.width > 0 && box.height > 0);
      const lanes = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 0];
      for (let i = 0; i < lanes.length; i++) {
        await page.waitForTimeout(260);
        await page.touchscreen.tap(box.x + box.width * (lanes[i] + 0.5) / 3, box.y + box.height * 0.80);
        if (i === 3 || i === 9) await capture(`playing-${i + 1}`);
      }
      await page.locator('#nb-revive-stop').waitFor({ state: 'visible', timeout: 60000 });
      await capture('failure');
      result.failureText = await page.locator('#nb-revive-stop').locator('..').innerText();
      if (reasonCheck) {
        assert(await page.locator('#nb-failure-reason').isVisible(), 'failure screen lacks the last judgment reason');
        assert.match(await page.locator('#nb-failure-reason').innerText(), /마지막/);
      }
      result.failureControls = await page.locator('.nb-revive-prompt .nb-btn').evaluateAll((buttons) => buttons.map((button) => ({
        text: button.textContent.trim(), width: button.clientWidth, scrollWidth: button.scrollWidth,
        whiteSpace: getComputedStyle(button).whiteSpace,
      })));
      if (phase === 'after') for (const control of result.failureControls) {
        assert.equal(control.whiteSpace, 'nowrap', `${control.text}: label can wrap`);
        assert(control.scrollWidth <= control.width + 1, `${control.text}: label overflows`);
      }
      await page.locator('#nb-revive-stop').click();
      await page.locator('#nb-res-retry').waitFor({ state: 'visible' });
      await capture('result');
      result.resultText = await page.locator('#nb-res-retry').locator('..').locator('..').innerText();
      await page.locator('#nb-res-retry').click();
      await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible' });
      await page.waitForTimeout(350);
      await capture('retry');
      result.feedback = await page.evaluate(() => window.__judgeHistory);
      result.stage = box;
      if (phase === 'after') {
        const shield = result.feedback.find((entry) => entry.text.includes('방어'));
        assert(shield, 'shield message was not emitted');
        assert.equal(new Set(shield.rects.map((rect) => Math.round(rect.y))).size, 1, 'shield message wraps');
        assert(shield.scrollWidth <= shield.width + 1, 'shield message overflows');
        assert(shield.shieldHidden, `zero shields shown alongside ${shield.shieldText}`);
      }
      assert.match(result.failureText, /라이프 소진/);
      assert.match(result.resultText, /LIVE FAILED/);
      assert.equal(result.errors.length, 0, result.errors.join('\n'));
      await context.close();
      console.log(`${phase} ${profile.name}: entry → play → failure → result → retry passed`);
    }
    if (phase === 'after' && process.env.NEON_QA_VARIANT === 'final') {
      // Android uses this origin via WebViewAssetLoader. Route it to the actual Vite build;
      // this checks bundled assets in Chromium, not an installed Android WebView.
      const builtRoot = path.resolve('dist');
      const indexPath = path.join(builtRoot, 'index.html');
      const html = fs.readFileSync(indexPath, 'utf8');
      const entry = html.match(/src="\.\/([^\"]+\.js)"/);
      assert(entry, 'built index has no bundled JavaScript entry');
      const digest = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      report.built = { origin: 'simulated WebViewAssetLoader', viewport: '360x780',
        indexSha256: digest(indexPath), script: entry[1], scriptSha256: digest(path.join(builtRoot, entry[1])), errors: [] };
      const context = await browser.newContext({ viewport: { width: 360, height: 780 },
        deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
      const page = await context.newPage();
      page.on('pageerror', (error) => report.built.errors.push(String(error)));
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://appassets.androidplatform.net' || url.pathname.startsWith('/api/')) return route.abort();
        const local = path.resolve(builtRoot, '.' + decodeURIComponent(url.pathname));
        if (!local.startsWith(builtRoot + path.sep) || !fs.existsSync(local) || !fs.statSync(local).isFile()) return route.abort();
        return route.fulfill({ path: local });
      });
      await page.goto('https://appassets.androidplatform.net/index.html', { waitUntil: 'domcontentloaded' });
      await page.locator('#nb-play-btn').waitFor({ state: 'visible', timeout: 30000 });
      await page.screenshot({ path: path.join(output, 'built-s22-lobby.png') });
      await page.locator('#nb-play-btn').click();
      await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible', timeout: 60000 });
      await page.waitForFunction(() => document.querySelector('#nb-judge').textContent.includes('방어'), null, { timeout: 12000 });
      const box = await page.locator('#stage-frame').boundingBox();
      for (const lane of [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 0]) {
        await page.waitForTimeout(260);
        await page.touchscreen.tap(box.x + box.width * (lane + 0.5) / 3, box.y + box.height * 0.80);
      }
      await page.locator('#nb-revive-stop').waitFor({ state: 'visible', timeout: 60000 });
      assert(await page.locator('#nb-failure-reason').isVisible());
      await page.screenshot({ path: path.join(output, 'built-s22-failure.png') });
      await page.locator('#nb-revive-stop').click();
      await page.locator('#nb-res-retry').waitFor({ state: 'visible' });
      await page.locator('#nb-res-retry').click();
      await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible' });
      assert.equal(report.built.errors.length, 0, report.built.errors.join('\n'));
      report.built.entryFailureRetry = 'passed';
      await context.close();
      console.log('after built s22: bundled entry → failure → retry passed');
    }
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    await browser.close();
    await server.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
