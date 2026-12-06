/* Same bundled first track decoded at two common device sample rates. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const cp = require('node:child_process');
const Module = require('node:module');
const ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('src/gameplay/SekaiChart.ts', 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = new Module('audio-rate-contract');
mod._compile(js, 'audio-rate-contract.js');

function generate(rate, channels) {
  const ffmpeg = process.env.NEON_FFMPEG || 'C:/Users/seo44/.local/bin/ffmpeg.exe';
  const pcm = cp.execFileSync(ffmpeg, ['-v', 'error', '-i', 'public/music/crisp_rush_funky_overdrive_bgm.mp3',
    '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', 'pipe:1'], { maxBuffer: 20000000 });
  const samples = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
  const streams = Array.from({ length: channels }, () => new Float32Array(samples.length / channels));
  for (let i = 0; i < samples.length; i++) streams[i % channels][Math.floor(i / channels)] = samples[i];
  const audio = { sampleRate: rate, numberOfChannels: channels, duration: streams[0].length / rate, getChannelData: (channel) => streams[channel] };
  return mod.exports.generateSekaiChartFromAudio(audio, 'EASY', 101, 1);
}
const at441 = generate(44100, 2);
const at480 = generate(48000, 2);
assert.equal(at441.length, at480.length, 'the same track must have the same number of notes across sample rates');
for (let i = 0; i < at441.length; i++) {
  assert(Math.abs(at441[i].timeSec - at480[i].timeSec) <= 0.025,
    `note ${i + 1} shifts with device sample rate: ${at441[i].timeSec} vs ${at480[i].timeSec}`);
  assert.equal(at441[i].kind, at480[i].kind, `note ${i + 1} kind differs across sample rates`);
  assert.equal(at441[i].lane, at480[i].lane, `note ${i + 1} lane differs across sample rates`);
  assert.equal(at441[i].chordCount, at480[i].chordCount, `note ${i + 1} chord differs across sample rates`);
  assert(Math.abs(at441[i].endTimeSec - at480[i].endTimeSec) <= 0.025, `note ${i + 1} end differs across sample rates`);
}
console.log(`Audio-rate contract passed: ${at441.length} notes at 44.1 and 48 kHz`);
