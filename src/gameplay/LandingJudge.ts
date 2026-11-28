import { GAME_CONFIG } from '../config/gameConfig';

export type JudgeGrade = 'PERFECT' | 'GREAT' | 'SPARK_SAVE' | 'MISS';

export interface JudgeResult {
  grade: JudgeGrade;
  correctedBallX: number;
  scoreMultiplier: number;
  feverDelta: number;
}

/**
 * 3-Tier Landing Judge + 18% Outer Edge Spark Save (eliminates frustrating unfair edge falls!)
 */
export function evaluateTileLanding(
  ballX: number,
  tileCenterX: number,
  tileHalfWidth: number = GAME_CONFIG.TILE_HALF_WIDTH
): JudgeResult {
  const offset = ballX - tileCenterX;
  const absOffset = Math.abs(offset);
  const ratio = absOffset / tileHalfWidth;

  if (ratio <= GAME_CONFIG.PERFECT_RATIO) {
    return { grade: 'PERFECT', correctedBallX: ballX, scoreMultiplier: 2.0, feverDelta: 15 };
  }
  if (ratio <= GAME_CONFIG.GREAT_RATIO) {
    return { grade: 'GREAT', correctedBallX: ballX, scoreMultiplier: 1.0, feverDelta: 8 };
  }
  if (ratio <= GAME_CONFIG.SPARK_SAVE_RATIO) {
    const safeX = tileCenterX + Math.sign(offset || 1) * (tileHalfWidth * 0.84);
    return { grade: 'SPARK_SAVE', correctedBallX: safeX, scoreMultiplier: 0.5, feverDelta: 0 };
  }

  return { grade: 'MISS', correctedBallX: ballX, scoreMultiplier: 0, feverDelta: -25 };
}
