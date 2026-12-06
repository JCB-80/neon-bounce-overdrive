/* Compare the lobby candidate with its parent through the actual Vite entry. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.NEON_PLAYWRIGHT_MODULE || 'I:/Projects/JoganeSmartFarm/node_modules/playwright');

const parent = process.env.NEON_LOBBY_PARENT || 'I:/Projects/neon-bounce-playfeel-20261206';
const candidate = process.cwd();
const output = path.join(process.env.NEON_QA_OUTPUT_ROOT || 'F:/ChatGPT_Work/2026-10-28/neon-bounce-playfeel-android-20261206', 'lobby-candidate');
fs.mkdirSync(output, { recursive: true });
const profiles = [
  { name: 'small', width: 320, height: 640 },
  { name: 's22', width: 360, height: 780 },
  { name: 'unfolded', width: 720, height: 800 },
];
const asset = 'art/pulse-stage-lobby-v1.png';
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function main() {
  const vite = await import(pathToFileURL(path.join(candidate, 'node_modules/vite/dist/node/index.js')).href);
  const browser = await chromium.launch({ executablePath: process.env.NEON_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const report = { passed: false, profiles: [], androidOrientation: 'portrait', errors: [] };
  let server;
  try {
    assert.equal(sha(path.join(candidate, 'public', asset)), sha(path.join(candidate, 'dist', asset)), 'built asset differs from source');
    report.assetSha256 = sha(path.join(candidate, 'public', asset));
    const snapshots = {};
    for (const [phase, root] of [['before', parent], ['after', candidate]]) {
      server = await vite.createServer({ root, cacheDir: path.join(candidate, '.qa', 'vite-lobby-' + phase), server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
      await server.listen();
      const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
      for (const profile of profiles) {
        const context = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR', reducedMotion: 'reduce' });
        const page = await context.newPage();
        page.on('pageerror', (error) => report.errors.push(`${phase}/${profile.name}: ${error}`));
        await page.route('**/*', (route) => {
          const url = new URL(route.request().url());
          return url.origin !== origin || url.pathname.startsWith('/api/') ? route.abort() : route.continue();
        });
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.locator('#nb-play-btn').waitFor({ state: 'visible', timeout: 30000 });
        if (phase === 'after') {
          const loaded = await page.evaluate(async (assetPath) => {
            const img = new Image();
            img.src = assetPath;
            await img.decode();
            return { width: img.naturalWidth, height: img.naturalHeight, background: getComputedStyle(document.querySelector('.nb-lobby')).backgroundImage };
          }, './' + asset);
          assert(loaded.width > 0 && loaded.height > 0 && loaded.background.includes('pulse-stage-lobby-v1.png'));
        }
        const boxes = await page.evaluate(() => {
          const selectors = ['.nb-brand', '#nb-settings-btn', '[data-mode="STAGE_TOUR"]', '[data-mode="GHOST_RACE"]', '[data-mode="OVERDRIVE_ENDLESS"]', '#nb-play-btn'];
          return Object.fromEntries(selectors.map((selector) => {
            const el = document.querySelector(selector);
            if (!el) throw new Error('Missing control: ' + selector);
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return [selector, { x: r.x, y: r.y, width: r.width, height: r.height, hit: el.contains(hit) }];
          }));
        });
        await page.screenshot({ path: path.join(output, `${profile.name}-${phase}.png`), animations: 'disabled' });
        snapshots[`${profile.name}-${phase}`] = boxes;
        if (phase === 'after') {
          for (const [selector, box] of Object.entries(boxes)) {
            const previous = snapshots[`${profile.name}-before`][selector];
            for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(box[key] - previous[key]) < 1, `${profile.name} ${selector} ${key} changed`);
            if (selector !== '.nb-brand') assert(box.hit, `${profile.name} ${selector} is blocked`);
          }
          await page.locator('#nb-settings-btn').click();
          await page.locator('#nb-modal-close').waitFor({ state: 'visible' });
          await page.locator('#nb-modal-close').click();
          await page.locator('[data-mode="GHOST_RACE"]').click();
          assert(await page.locator('[data-mode="GHOST_RACE"]').evaluate((el) => el.classList.contains('active')));
          await page.locator('[data-mode="STAGE_TOUR"]').click();
          await page.locator('#nb-play-btn').click();
          await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible', timeout: 60000 });
          report.profiles.push({ ...profile, controlsUnchanged: true, settingsModePlay: 'passed', boxes });
        }
        await context.close();
      }
      await server.close();
      server = null;
    }
    assert.equal(report.errors.length, 0, report.errors.join('\n'));
    report.passed = true;
    console.log('Lobby art: source and built assets match; three portrait profiles preserve controls and play entry.');
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    if (server) await server.close();
    await browser.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
