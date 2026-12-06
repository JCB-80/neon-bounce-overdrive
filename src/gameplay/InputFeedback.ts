import type { SekaiNote } from './SekaiChart';

export type PressFeedback = 'FAST' | 'LATE' | 'WRONG_LANE';
export type MissReason = 'UNPLAYED' | 'HOLD_RELEASE';
export type FailureCause = 'FAST' | 'LATE' | MissReason;

export function explainRejectedPress(
  notes: readonly SekaiNote[], lane: number, songTime: number
): PressFeedback | null {
  let neighboringLane = false;
  let nearbySameLane: PressFeedback | null = null;
  let nearestSame = 245;
  for (const note of notes) {
    const delta = (songTime - note.timeSec) * 1000;
    if (delta < -245) break;
    if (delta > 245 || note.hit || note.kind === 'FLICK') continue;
    if (note.lane !== lane) {
      if (!note.missed && Math.abs(delta) <= 90) neighboringLane = true;
      continue;
    }
    if (Math.abs(delta) <= 155 && !note.missed) return null;
    if (Math.abs(delta) <= nearestSame) {
      nearestSame = Math.abs(delta);
      nearbySameLane = delta < 0 ? 'FAST' : 'LATE';
    }
  }
  return neighboringLane ? 'WRONG_LANE' : nearbySameLane;
}

export const PRESS_LABELS: Record<PressFeedback, string> = {
  FAST: '너무 빠름', LATE: '너무 늦음', WRONG_LANE: '다른 칸',
};

export function judgeFeedback(
  grade: string, bias: 'EXACT' | 'FAST' | 'LATE', reason?: MissReason
): string {
  if (reason === 'UNPLAYED') return '노트 놓침';
  if (reason === 'HOLD_RELEASE') return '너무 일찍 뗌';
  const timing = bias === 'FAST' ? '빠름' : bias === 'LATE' ? '늦음' : '';
  return timing ? grade + ' · ' + timing : grade;
}

/** Describes the final judgment only; earlier mistakes may also have reduced life. */
export function failureHint(cause: FailureCause): string {
  switch (cause) {
    case 'FAST': return '마지막 입력이 빨랐어요. 노트가 판정선에 닿을 때 눌러 보세요.';
    case 'LATE': return '마지막 입력이 늦었어요. 노트가 판정선에 닿을 때 눌러 보세요.';
    case 'HOLD_RELEASE': return '마지막 롱 노트를 일찍 뗐어요. 끝까지 누른 뒤 손을 떼세요.';
    case 'UNPLAYED': return '마지막 노트를 놓쳤어요. 노트가 내려오는 칸을 눌러 보세요.';
  }
}
