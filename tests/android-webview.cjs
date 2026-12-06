/* Drives only the fresh QA emulator identified by android-virtual.py. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const adbExe = process.env.NEON_ANDROID_ADB;
const adbPort = process.env.NEON_ANDROID_ADB_PORT;
const serial = process.env.NEON_ANDROID_SERIAL;
const pkg = process.env.NEON_ANDROID_PACKAGE;
const cdpPort = Number(process.env.NEON_ANDROID_CDP_PORT);
const out = process.env.NEON_ANDROID_OUT;
assert(adbExe && adbPort && /^emulator-\d+$/.test(serial || '') && pkg === 'com.haman.neonbounce.qa' && cdpPort && out);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const adb = (...args) => execFileSync(adbExe, ['-P', adbPort, '-s', serial, ...args], { encoding: 'utf8', timeout: 40000, windowsHide: true }).trim();
const capture = (name) => {
  const png = execFileSync(adbExe, ['-P', adbPort, '-s', serial, 'exec-out', 'screencap', '-p'], { encoding: null, timeout: 40000, windowsHide: true, maxBuffer: 24 * 1024 * 1024 });
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  fs.writeFileSync(path.join(out, name + '.png'), png);
};

async function connect() {
  let target;
  for (let i = 0; i < 40; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${cdpPort}/json`, { signal: AbortSignal.timeout(3000) });
      target = (await response.json()).find((entry) => entry.type === 'page' && entry.url.includes('appassets.androidplatform.net'));
      if (target) break;
    } catch { /* wait for the app's WebView */ }
    await sleep(500);
  }
  assert(target?.webSocketDebuggerUrl, 'debuggable QA WebView was not found');
  const targetPath = new URL(target.webSocketDebuggerUrl).pathname;
  const ws = new WebSocket(`ws://127.0.0.1:${cdpPort}${targetPath}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let next = 1;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params?.exceptionDetails?.text || 'WebView exception');
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject, timer } = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(timer);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = next++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'WebView evaluation failed');
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  return { ws, send, evaluate, errors };
}

async function waitFor(cdp, expression, label, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await cdp.evaluate(expression)) return; } catch { /* navigation may be in progress */ }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

const visible = (selector) => `(() => {const e=document.querySelector(${JSON.stringify(selector)});return !!e && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';})()`;
async function tapElement(cdp, selector) {
  const box = await cdp.evaluate(`(() => {const e=document.querySelector(${JSON.stringify(selector)}); if(!e)return null; const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,w:innerWidth,h:innerHeight};})()`);
  assert(box && box.w > 0 && box.h > 0, `missing ${selector}`);
  const sizes = [...adb('shell', 'wm', 'size').matchAll(/(?:Physical|Override) size:\s*(\d+)x(\d+)/g)];
  assert(sizes.length, 'emulator size unavailable');
  const physical = sizes.at(-1);
  adb('shell', 'input', 'tap', String(Math.round(box.x * Number(physical[1]) / box.w)), String(Math.round(box.y * Number(physical[2]) / box.h)));
}

async function main() {
  const report = { kind: 'Android QA WebView on isolated AVD', passed: false, exceptions: [] };
  let cdp;
  try {
    cdp = await connect();
    await waitFor(cdp, visible('#nb-play-btn'), 'Android lobby');
    report.s22Viewport = await cdp.evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})');
    if (fs.existsSync(path.join(process.cwd(), 'public', 'art', 'pulse-stage-lobby-v1.png'))) {
      report.lobbyArt = await cdp.evaluate(`(async () => {
        const image = new Image();
        image.src = './art/pulse-stage-lobby-v1.png';
        await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight,
          background: getComputedStyle(document.querySelector('.nb-lobby')).backgroundImage };
      })()`);
      assert(report.lobbyArt.width > 0 && report.lobbyArt.height > 0 &&
        report.lobbyArt.background.includes('pulse-stage-lobby-v1.png'), 'packaged Android lobby art did not load');
    }
    capture('s22-lobby');
    await tapElement(cdp, '#nb-play-btn');
    await waitFor(cdp, visible('.nb-ingame:not(.nb-hidden)'), 'manual game');
    await sleep(1200);
    capture('s22-manual-game');
    for (const x of [180, 540, 900, 540, 180, 900]) {
      adb('shell', 'input', 'tap', String(x), '1850');
      await sleep(260);
    }
    await waitFor(cdp, visible('#nb-revive-stop'), 'manual failure', 45000);
    report.manualFailure = await cdp.evaluate("document.querySelector('#nb-failure-reason')?.innerText || ''");
    assert.match(report.manualFailure, /마지막/);
    capture('s22-failure');
    await tapElement(cdp, '#nb-revive-stop');
    await waitFor(cdp, visible('#nb-res-retry'), 'manual result');
    await tapElement(cdp, '#nb-res-retry');
    await waitFor(cdp, visible('.nb-ingame:not(.nb-hidden)'), 'manual retry');
    await tapElement(cdp, '#nb-exit-btn');
    await waitFor(cdp, visible('#nb-play-btn'), 'return to lobby');
    report.manualEntryFailureRetry = 'passed';

    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        if(this.buffer && this.buffer.duration>5) window.__qaMusic={ctx:this.context,when:args[0]||this.context.currentTime,offset:args[1]||0,rate:this.playbackRate.value,duration:this.buffer.duration};
        return start.apply(this,args);
      };
    })();` });
    await cdp.send('Page.navigate', { url: 'https://appassets.androidplatform.net/index.html?autoplay=1' });
    await waitFor(cdp, visible('#nb-play-btn'), 'autoplay lobby');
    await tapElement(cdp, '#nb-play-btn');
    await waitFor(cdp, visible('.nb-ingame:not(.nb-hidden)'), 'autoplay game');
    const deadline = Date.now() + 90000;
    const samples = [];
    const screenshots = new Set();
    while (Date.now() < deadline) {
      const state = await cdp.evaluate(`(() => {
        const done=document.querySelector('#nb-res-retry');
        const failed=document.querySelector('#nb-revive-stop');
        const p=parseFloat(document.querySelector('#nb-prog-fill')?.style.width||'0')/100;
        const m=window.__qaMusic;
        return {done:!!done,failed:!!failed,progress:p,context:m?.ctx.state||null,
          audio:m ? (m.ctx.currentTime-m.when)*m.rate+m.offset : null,
          visual:m ? p*m.duration : null};
      })()`);
      if (state.failed) throw new Error('Autoplay failed before the song ended');
      if (state.done) break;
      if (state.audio !== null && state.context === 'running' && state.progress > 0.1 && state.progress < 0.9) {
        samples.push({ progress: state.progress, driftMs: (state.visual - state.audio) * 1000 });
      }
      for (const [threshold, name] of [[0.72, 's22-late-72'], [0.80, 's22-late-80'], [0.88, 's22-late-88']]) {
        if (state.progress >= threshold && !screenshots.has(name)) { capture(name); screenshots.add(name); }
      }
      await sleep(450);
    }
    await waitFor(cdp, visible('#nb-res-retry'), 'full song result', 10000);
    report.fullResult = await cdp.evaluate("document.querySelector('#nb-res-retry').parentElement.parentElement.innerText");
    assert.match(report.fullResult, /LIVE CLEAR|FULL COMBO|ALL PERFECT/);
    assert(samples.length >= 5, 'insufficient Android audio clock samples');
    const abs = samples.map((sample) => Math.abs(sample.driftMs)).sort((a, b) => a - b);
    report.clock = { samples: samples.length, p95AbsMs: abs[Math.floor((abs.length - 1) * 0.95)], maxAbsMs: abs.at(-1) };
    assert(report.clock.p95AbsMs <= 200, `Android audio/visual clock drift exceeded 200 ms: ${report.clock.p95AbsMs}`);
    capture('s22-full-result');
    report.fullSongAutoplay = 'passed';
    report.savedBeforeRestart = await cdp.evaluate(`(() => {const s=JSON.parse(localStorage.getItem('neon_bounce_overdrive_save_v1'));return {gems:s.gems,score:s.highScores.st01_funky_overdrive};})()`);
    report.exceptions.push(...cdp.errors);
    cdp.ws.close();

    adb('shell', 'wm', 'size', '1440x1600');
    adb('shell', 'wm', 'density', '320');
    adb('shell', 'am', 'force-stop', pkg);
    adb('shell', 'am', 'start', '-W', '-n', `${pkg}/com.haman.neonbounce.MainActivity`);
    const pid = adb('shell', 'pidof', pkg).split(/\s+/)[0];
    adb('forward', '--remove', `tcp:${cdpPort}`);
    adb('forward', `tcp:${cdpPort}`, `localabstract:webview_devtools_remote_${pid}`);
    cdp = await connect();
    await waitFor(cdp, visible('#nb-play-btn'), 'fold-size lobby');
    report.foldViewport = await cdp.evaluate('({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})');
    report.savedAfterRestart = await cdp.evaluate(`(() => {const s=JSON.parse(localStorage.getItem('neon_bounce_overdrive_save_v1'));return {gems:s.gems,score:s.highScores.st01_funky_overdrive};})()`);
    assert.deepEqual(report.savedAfterRestart, report.savedBeforeRestart, 'QA save changed after restart');
    capture('fold-lobby');
    await tapElement(cdp, '#nb-play-btn');
    await waitFor(cdp, visible('.nb-ingame:not(.nb-hidden)'), 'fold-size game');
    await sleep(1700);
    capture('fold-game');
    report.foldEntryAndRestart = 'passed';
    report.exceptions.push(...cdp.errors);
    assert.equal(report.exceptions.length, 0, report.exceptions.join('\n'));
    report.passed = true;
  } finally {
    if (cdp) cdp.ws.close();
    fs.writeFileSync(path.join(out, 'webview-report.json'), JSON.stringify(report, null, 2));
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
