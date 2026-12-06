import type { DifficultyTier } from '../config/gameConfig';

export type SekaiNoteKind = 'TAP' | 'CRITICAL' | 'FLICK' | 'HOLD';
export type SekaiJudgeGrade = 'PERFECT' | 'GREAT' | 'GOOD' | 'BAD' | 'MISS';

export interface SekaiNote {
  readonly id: number;
  readonly lane: 0 | 1 | 2; // 3-finger portrait lanes: Left(0), Center(1), Right(2)
  readonly timeSec: number;
  readonly endTimeSec: number; // > timeSec for HOLD notes
  readonly kind: SekaiNoteKind;
  readonly chordCount: number; // 1 = single, 2 = 2-finger chord, 3 = 3-finger chord
  hit: boolean;
  missed: boolean;
  holding: boolean;
  holdCompleted: boolean;
  lastTickSec: number;
}

export interface SekaiJudgeResult {
  grade: SekaiJudgeGrade;
  scoreRatio: number;
  keepsCombo: boolean;
  hpDelta: number;
}

/**
 * Project SEKAI authentic 5-tier timing windows (slightly ergonomic for mobile web):
 * PERFECT ±48ms | GREAT ±88ms | GOOD ±118ms (breaks combo, 0 HP) | BAD ±150ms (-50 HP) | MISS >150ms (-80 HP)
 */
export function evaluateSekaiTiming(absDeltaMs: number): SekaiJudgeResult {
  if (absDeltaMs <= 48) {
    return { grade: 'PERFECT', scoreRatio: 1.0, keepsCombo: true, hpDelta: 5 };
  }
  if (absDeltaMs <= 88) {
    return { grade: 'GREAT', scoreRatio: 0.7, keepsCombo: true, hpDelta: 0 };
  }
  if (absDeltaMs <= 118) {
    return { grade: 'GOOD', scoreRatio: 0.5, keepsCombo: false, hpDelta: 0 };
  }
  if (absDeltaMs <= 150) {
    return { grade: 'BAD', scoreRatio: 0, keepsCombo: false, hpDelta: -50 };
  }
  return { grade: 'MISS', scoreRatio: 0, keepsCombo: false, hpDelta: -80 };
}

/**
 * Generates an authentic 3-Finger Portrait Project SEKAI-style chart directly from an AudioBuffer:
 * - True autocorrelation BPM + downbeat phase alignment
 * - Taps, Gold Critical Taps, Pink Flicks, Emerald Long-Holds, and 2-3 Finger Simultaneous Chords!
 */
export function generateSekaiChartFromAudio(
  buffer: AudioBuffer,
  difficulty: DifficultyTier,
  seed: number,
  stageNo = 1
): SekaiNote[] {
  const sourceRate = buffer.sampleRate;
  // Analyse the first track on the same sample grid across common device rates.
  // This changes chart analysis only; the AudioBuffer used for playback is untouched.
  const sr = stageNo === 1 && sourceRate >= 32000 ? 44100 : sourceRate;
  const resample = (source: Float32Array): Float32Array => {
    if (sr === sourceRate) return source;
    const out = new Float32Array(Math.round(source.length * sr / sourceRate));
    const last = source.length - 1;
    for (let i = 0; i < out.length; i++) {
      const pos = i * sourceRate / sr;
      const left = Math.min(last, Math.floor(pos));
      const fraction = pos - left;
      out[i] = source[left] + (source[Math.min(last, left + 1)] - source[left]) * fraction;
    }
    return out;
  };
  const ch0 = resample(buffer.getChannelData(0));
  const ch1 = buffer.numberOfChannels > 1 ? resample(buffer.getChannelData(1)) : ch0;
  const len = ch0.length;

  const frameSize = 1024;
  const hop = 512;
  const numFrames = Math.floor((len - frameSize) / hop);
  const frameDur = hop / sr;

  const lowE = new Float32Array(numFrames);
  const midE = new Float32Array(numFrames);
  const hiE = new Float32Array(numFrames);
  const rmsArr = new Float32Array(numFrames);

  let lpState = 0;
  let lpMidState = 0;
  const alphaLow = Math.min(0.25, (2 * Math.PI * 150) / sr);
  const alphaMid = Math.min(0.65, (2 * Math.PI * 2000) / sr);

  let totalRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const start = f * hop;
    let eL = 0, eM = 0, eH = 0, eTot = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = 0.5 * (ch0[start + i] + ch1[start + i]);
      lpState += alphaLow * (s - lpState);
      lpMidState += alphaMid * (s - lpMidState);
      const low = lpState;
      const mid = lpMidState - lpState;
      const hi = s - lpMidState;
      eL += low * low;
      eM += mid * mid;
      eH += hi * hi;
      eTot += s * s;
    }
    lowE[f] = eL / frameSize;
    midE[f] = eM / frameSize;
    hiE[f] = eH / frameSize;
    rmsArr[f] = Math.sqrt(eTot / frameSize);
    totalRms += rmsArr[f];
  }
  const meanRms = totalRms / Math.max(1, numFrames);

  // 1) True BPM Detection via low-band kick onset autocorrelation (95..178 BPM)
  const kickOnset = new Float32Array(numFrames);
  for (let f = 1; f < numFrames; f++) {
    kickOnset[f] = Math.max(0, lowE[f] - lowE[f - 1]);
  }
  const maxScan = Math.min(numFrames, Math.floor(35 / frameDur));
  let bestLag = Math.round((60 / 128) / frameDur);
  let bestCorr = -1;
  const minLag = Math.max(4, Math.round((60 / 178) / frameDur));
  const maxLag = Math.min(Math.floor(maxScan * 0.4), Math.round((60 / 95) / frameDur));
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let f = 0; f < maxScan - lag; f += 2) {
      sum += kickOnset[f] * kickOnset[f + lag];
    }
    if (sum > bestCorr) {
      bestCorr = sum;
      bestLag = lag;
    }
  }
  const beatSec = bestLag * frameDur;

  // 2) Exact Downbeat Phase
  let bestPhase = 0;
  let bestPhaseScore = -1;
  for (let p = 0; p < 32; p++) {
    const cand = (p / 32) * beatSec;
    let sum = 0;
    for (let t = cand; t < Math.min(buffer.duration - 0.5, 45); t += beatSec) {
      const fi = Math.min(numFrames - 1, Math.max(0, Math.round(t / frameDur)));
      sum += kickOnset[fi] * 2.0 + lowE[fi];
    }
    if (sum > bestPhaseScore) {
      bestPhaseScore = sum;
      bestPhase = cand;
    }
  }

  let rng = (seed * 2654435761) | 0;
  const rnd = () => {
    rng = (rng * 1664525 + 1013904223) | 0;
    return ((rng >>> 0) % 10000) / 10000;
  };

  const notes: SekaiNote[] = [];
  let nextId = 1;
  // Track when each lane becomes free (for HOLD notes)
  const laneBusyUntil = [0, 0, 0];
  let prevLane: 0 | 1 | 2 = 1;

  // Give player 1.35s lead-in so first note approaches smoothly from the horizon!
  let tCursor = bestPhase;
  while (tCursor < 1.35) tCursor += beatSec;

  let beatIndex = 0;
  while (tCursor < buffer.duration - 0.85) {
    const isFirstStageLesson = stageNo === 1 && beatIndex < 6;
    const fi = Math.min(numFrames - 2, Math.max(2, Math.round(tCursor / frameDur)));
    const isDrop = rmsArr[fi] > meanRms * 1.22;
    const isStrongKick = kickOnset[fi] > 0 && lowE[fi] > lowE[Math.max(0, fi - 2)] * 1.15;
    const isSustained = midE[fi] > lowE[fi] * 0.5 && rmsArr[fi] > meanRms * 0.78;
    const isHighAccent = hiE[fi] > lowE[fi] * 0.85;

    // Pick available lanes (not currently inside a HOLD note)
    const freeLanes: Array<0 | 1 | 2> = [];
    for (const l of [0, 1, 2] as const) {
      if (tCursor >= laneBusyUntil[l] + 0.14) freeLanes.push(l);
    }

    if (freeLanes.length > 0) {
      // 2-Button Simultaneous Chords across ALL 20 levels (progressively denser from LV.1 to LV.20!)
      let chordSize = 1;
      const twoChordEvery = stageNo >= 16 ? 3 : stageNo >= 11 ? 4 : stageNo >= 6 ? 5 : 8;
      if (isFirstStageLesson) {
        chordSize = 1;
      } else if (stageNo >= 15 && isDrop && beatIndex % 8 === 0 && freeLanes.length === 3) {
        chordSize = 3; // 3-finger simultaneous power chord on LV.15~20!
      } else if (beatIndex > 2 && beatIndex % twoChordEvery === 0 && freeLanes.length >= 2) {
        chordSize = 2; // 2-button simultaneous chord!
      }

      // Choose lanes cleanly
      const chosen: Array<0 | 1 | 2> = [];
      if (isFirstStageLesson) {
        const opening: readonly (0 | 1 | 2)[] = [0, 1, 2, 1, 0, 1];
        chosen.push(opening[beatIndex]);
      } else if (chordSize === 3) {
        chosen.push(0, 1, 2);
      } else if (chordSize === 2) {
        // Classic 2-finger outer (0+2) or adjacent (0+1 / 1+2)
        const pair: Array<0 | 1 | 2> =
          beatIndex % 3 === 0 ? [0, 2] : beatIndex % 3 === 1 ? [0, 1] : [1, 2];
        for (const l of pair) if (freeLanes.includes(l)) chosen.push(l);
        if (chosen.length === 0) chosen.push(freeLanes[0]);
      } else if (stageNo === 1) {
        // Short, readable motifs keep the opening track consistent across audio devices.
        const motifs: readonly (readonly (0 | 1 | 2)[])[] = [[0, 1, 2, 1], [2, 1, 0, 1], [0, 1, 0, 1, 2, 1]];
        const motif = motifs[Math.floor((beatIndex - 6) / 8) % motifs.length];
        const want = motif[(beatIndex - 6) % motif.length];
        chosen.push(freeLanes.includes(want) ? want : freeLanes[0]);
      } else {
        // Ergonomic Index-Middle-Ring (검지·중지·약지) rolling patterns & melody tracking!
        // Avoid tiring Ring-finger (lane 2) consecutive jackhammers; favor smooth 0->1->2 / 2->1->0 trills.
        const tot = lowE[fi] + midE[fi] + hiE[fi] + 1e-8;
        const bright = (midE[fi] * 0.5 + hiE[fi] * 1.6) / tot;
        let want: 0 | 1 | 2 = bright < 0.34 ? 0 : bright > 0.62 ? 2 : 1;
        if (want === 2 && prevLane === 2) {
          want = 1; // prevent ring-finger jackhammer fatigue
        } else if (want === prevLane && rnd() > 0.35) {
          want = prevLane === 0 ? 1 : prevLane === 2 ? 1 : rnd() > 0.5 ? 0 : 2;
        }
        chosen.push(freeLanes.includes(want) ? want : freeLanes[0]);
      }

      for (const lane of chosen) {
        let kind: SekaiNoteKind = 'TAP';
        let endTimeSec = tCursor;

        if (!isFirstStageLesson && chordSize === 1 && isSustained && beatIndex % 7 === 3 && tCursor + beatSec * 2.2 < buffer.duration - 0.8) {
          kind = 'HOLD';
          endTimeSec = tCursor + beatSec * (difficulty === 'EASY' ? 1.5 : 2.0);
          laneBusyUntil[lane] = endTimeSec;
        } else if (
          !isFirstStageLesson && difficulty !== 'EASY' &&
          (isHighAccent || beatIndex % 6 === 5) &&
          beatIndex % 5 === 0
        ) {
          kind = 'FLICK';
        } else if (isDrop && (isStrongKick || chordSize >= 2) && beatIndex % 4 === 0) {
          kind = 'CRITICAL';
        }

        notes.push({
          id: nextId++,
          lane,
          timeSec: tCursor,
          endTimeSec,
          kind,
          chordCount: chosen.length,
          hit: false,
          missed: false,
          holding: false,
          holdCompleted: false,
          lastTickSec: tCursor,
        });
        prevLane = lane;
      }
    }

    beatIndex++;
    // Smooth 20-stage progressive density (LV.1 gentle -> LV.20 extreme!)
    const useHalfBeat =
      (stageNo >= 16 && (isDrop || beatIndex % 3 !== 0)) ||
      (stageNo >= 11 && isDrop && beatIndex % 2 === 0) ||
      (stageNo >= 6 && isDrop && beatIndex % 4 === 0);
    tCursor += beatSec * (useHalfBeat ? 0.5 : 1.0);
  }

  if (stageNo !== 1 || notes.length < 8) return notes;

  // In the first song, reshape a few existing single taps into short echo pairs
  // only when a melody-rich phrase also has a real offbeat accent. The number of
  // scored notes and all timing grades stay unchanged.
  const lowPrefix = new Float64Array(numFrames + 1);
  const midPrefix = new Float64Array(numFrames + 1);
  const highPrefix = new Float64Array(numFrames + 1);
  for (let i = 0; i < numFrames; i++) {
    lowPrefix[i + 1] = lowPrefix[i] + lowE[i];
    midPrefix[i + 1] = midPrefix[i] + midE[i];
    highPrefix[i + 1] = highPrefix[i] + hiE[i];
  }
  const totalMidShare = midPrefix[numFrames] /
    Math.max(1e-8, lowPrefix[numFrames] + midPrefix[numFrames] + highPrefix[numFrames]);
  const phraseSec = beatSec * 4;
  const firstTime = notes[0].timeSec;
  const melodyRichAt = (time: number): boolean => {
    const phrase = Math.max(0, Math.floor((time - firstTime) / phraseSec));
    const begin = Math.max(0, Math.floor((firstTime + phrase * phraseSec) / frameDur));
    const end = Math.min(numFrames, Math.ceil((firstTime + (phrase + 1) * phraseSec) / frameDur));
    const low = lowPrefix[end] - lowPrefix[begin];
    const mid = midPrefix[end] - midPrefix[begin];
    const high = highPrefix[end] - highPrefix[begin];
    return mid / Math.max(1e-8, low + mid + high) > totalMidShare + 0.006;
  };
  const hasOffbeatAccent = (time: number): boolean => {
    // The energy frame covers 1024 samples; compare its centre to the target.
    const center = Math.round((time - frameSize / (2 * sr)) / frameDur);
    const radius = Math.max(1, Math.floor(0.045 / frameDur));
    const rise = (i: number): number => Math.max(0, midE[i] - midE[i - 1]) + Math.max(0, hiE[i] - hiE[i - 1]);
    let peakRise = 0;
    for (let i = Math.max(1, center - radius); i <= Math.min(numFrames - 1, center + radius); i++) {
      peakRise = Math.max(peakRise, rise(i));
    }
    const from = Math.max(1, Math.floor((time - 0.24) / frameDur));
    const to = Math.max(from + 1, Math.min(numFrames, Math.floor((time - 0.10) / frameDur)));
    let earlierRise = 0;
    for (let i = from; i < to; i++) earlierRise += rise(i);
    return peakRise > (earlierRise / (to - from)) * 1.4 && peakRise > 1e-8;
  };

  const result = notes.slice();
  let lastEcho = -Infinity;
  for (let i = 1; i < notes.length; i++) {
    const note = notes[i];
    const previous = result[i - 1];
    if (note.timeSec < buffer.duration * 0.5 || note.kind !== 'TAP' || note.chordCount !== 1 ||
        previous.kind !== 'TAP' || previous.chordCount !== 1 || !melodyRichAt(note.timeSec)) continue;
    const gap = note.timeSec - previous.timeSec;
    if (gap < 0.4 || gap > beatSec * 1.1 || note.timeSec - lastEcho < phraseSec) continue;
    const echoTime = previous.timeSec + gap * 0.5;
    if (!hasOffbeatAccent(echoTime)) continue;
    const safe = ([0, 1, 2] as const).filter((lane) => lane !== previous.lane && !notes.some((hold) =>
      hold.kind === 'HOLD' && hold.lane === lane && hold.timeSec < echoTime && hold.endTimeSec + 0.14 > echoTime));
    if (!safe.length) continue;
    const lane = safe.includes(note.lane) ? note.lane : safe[0];
    result[i] = { ...note, lane, timeSec: echoTime, endTimeSec: echoTime, lastTickSec: echoTime };
    lastEcho = echoTime;
  }
  return result;
}
