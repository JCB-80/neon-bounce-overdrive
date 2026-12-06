import { pick } from '../i18n/i18n';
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
  FAST: pick('너무 빠름', 'TOO FAST', '早すぎ'),
  LATE: pick('너무 늦음', 'TOO LATE', '遅すぎ'),
  WRONG_LANE: pick('다른 칸', 'WRONG LANE', 'レーン違い'),
};

export function judgeFeedback(
  grade: string, bias: 'EXACT' | 'FAST' | 'LATE', reason?: MissReason
): string {
  if (reason === 'UNPLAYED') return pick('노트 놓침', 'MISSED NOTE', '見逃し');
  if (reason === 'HOLD_RELEASE') return pick('너무 일찍 뗌', 'EARLY RELEASE', '早く離した');
  const timing =
    bias === 'FAST' ? pick('빠름', 'FAST', '早い') : bias === 'LATE' ? pick('늦음', 'LATE', '遅い') : '';
  return timing ? grade + ' · ' + timing : grade;
}

/** Describes the final judgment only; earlier mistakes may also have reduced life. */
export function failureHint(cause: FailureCause): string {
  switch (cause) {
    case 'FAST':
      return pick(
        '마지막 입력이 빨랐어요. 노트가 판정선에 닿을 때 눌러 보세요.',
        'Last tap was too early. Tap right as the note hits the line.',
        '最後のタップが早すぎました。判定線に重なる瞬間にタップ！'
      );
    case 'LATE':
      return pick(
        '마지막 입력이 늦었어요. 노트가 판정선에 닿을 때 눌러 보세요.',
        'Last tap was too late. Tap right as the note hits the line.',
        '最後のタップが遅すぎました。判定線に重なる瞬間にタップ！'
      );
    case 'HOLD_RELEASE':
      return pick(
        '마지막 롱 노트를 일찍 뗐어요. 끝까지 누른 뒤 손을 떼세요.',
        'Released the hold note too early. Keep holding until the tail ends.',
        'ロングノーツを早く離しました。最後まで押し続けましょう。'
      );
    case 'UNPLAYED':
      return pick(
        '마지막 노트를 놓쳤어요. 노트가 내려오는 칸을 눌러 보세요.',
        'Missed the last note. Tap the matching lane as it arrives.',
        '最後のノーツを逃しました。落ちてくるレーンをタップ！'
      );
  }
}
