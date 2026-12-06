/* Small deterministic chart contract, using the exported chart generator. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const cp = require('node:child_process');
const Module = require('node:module');
const ts = require('typescript');

function load(source) {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = new Module('chart-contract');
  mod._compile(js, 'chart-contract.js');
  return mod.exports;
}
function sampleAudio(varyMelody = true) {
  const sampleRate = 8000;
  const duration = 14;
  const samples = new Float32Array(sampleRate * duration);
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const pulse = Math.exp(-((t % 0.5) / 0.06));
    const richPhrase = varyMelody && t > 7 && Math.floor((t - 7) / 2) % 2 === 0;
    const melody = richPhrase ? 0.55 : 0.18;
    const offbeat = richPhrase ? Math.exp(-Math.pow(((t % 0.5) - 0.25) / 0.055, 2)) : 0;
    samples[i] = (0.38 * Math.sin(2 * Math.PI * 90 * t) + melody * Math.sin(2 * Math.PI * 650 * t)) * (0.35 + 0.65 * pulse)
      + 0.4 * Math.sin(2 * Math.PI * 1300 * t) * offbeat;
  }
  return { sampleRate, duration, numberOfChannels: 1, getChannelData: () => samples };
}
function groups(notes) {
  const result = [];
  for (const note of notes) {
    let last = result.at(-1);
    if (!last || Math.abs(last.time - note.timeSec) > 0.002) result.push(last = { time: note.timeSec, notes: [] });
    last.notes.push(note);
  }
  return result;
}

const current = load(fs.readFileSync('src/gameplay/SekaiChart.ts', 'utf8'));
const prior = load(cp.execFileSync('git', ['show', 'e490a82:src/gameplay/SekaiChart.ts'], { encoding: 'utf8' }));
const audio = sampleAudio();
const chart = current.generateSekaiChartFromAudio(audio, 'EASY', 101, 1);
const before = prior.generateSekaiChartFromAudio(audio, 'EASY', 101, 1);
const first = groups(chart).slice(0, 6);
assert.equal(first.length, 6);
assert(first.every((event) => event.notes.length === 1 && ['TAP', 'CRITICAL'].includes(event.notes[0].kind)), 'intro must teach one tap at a time');
assert.deepEqual(first.map((event) => event.notes[0].lane), [0, 1, 2, 1, 0, 1], 'intro must walk through adjacent lanes');
assert.equal(chart.length, before.length, 'the first-song chart must retain its number of scored notes');
assert.deepEqual(current.generateSekaiChartFromAudio(audio, 'EASY', 101, 2), prior.generateSekaiChartFromAudio(audio, 'EASY', 101, 2), 'other stages must remain unchanged');
for (const n of [48, 49, 88, 89, 118, 119, 150, 151]) assert.deepEqual(current.evaluateSekaiTiming(n), prior.evaluateSekaiTiming(n));
for (let i = 1; i < chart.length; i++) assert(chart[i].timeSec >= chart[i - 1].timeSec, 'notes must remain ordered');
for (const lane of [0, 1, 2]) {
  let holdUntil = -1;
  for (const note of chart.filter((entry) => entry.lane === lane)) {
    assert(note.timeSec >= holdUntil - 0.001, 'a note overlaps an active hold in the same lane');
    if (note.kind === 'HOLD') holdUntil = note.endTimeSec;
  }
}
function lateQuickPairs(notes) {
  const events = groups(notes);
  return events.slice(1).filter((event, i) => event.time > audio.duration / 2 &&
    event.time - events[i].time >= 0.20 && event.time - events[i].time <= 0.36).length;
}
const flatChart = current.generateSekaiChartFromAudio(sampleAudio(false), 'EASY', 101, 1);
assert(lateQuickPairs(chart) > lateQuickPairs(flatChart), 'melody-rich later phrases should introduce more short rhythmic pairs than a steady backing');
console.log(`Chart contract passed: ${chart.length} notes, guided opening, existing timing windows and unchanged stage 2`);
