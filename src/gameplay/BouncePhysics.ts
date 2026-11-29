import { GAME_CONFIG, type TileGimmickType } from '../config/gameConfig';

export interface BeatNode {
  readonly index: number;
  readonly timeSec: number;
  readonly xPos: number;
  readonly zPos: number;
  readonly type: TileGimmickType;
  readonly isSpring: boolean;
  readonly isRail: boolean;
  readonly isMirrorSplit: boolean;
  readonly glitchX: number | null;
  judged?: boolean;
}

export interface BallTransform {
  x: number;
  y: number;
  z: number;
  normalizedProgress: number;
  dualSplitOffset: number;
  isSpringArc?: boolean;
  isRailGlide?: boolean;
}

/**
 * Deterministic Beat-Locked Parabolic Bounce Formula:
 * Y(u) = 4 * H_peak * u * (1 - u), guaranteed Y=0 at u=0 and u=1 regardless of BPM!
 */
export function computeDeterministicBounce(
  songTimeSec: number,
  prevNode: BeatNode,
  nextNode: BeatNode,
  currentBallX: number,
  dualActive: boolean
): BallTransform {
  const duration = Math.max(0.08, nextNode.timeSec - prevNode.timeSec);
  const rawU = (songTimeSec - prevNode.timeSec) / duration;
  const u = Math.max(0, Math.min(1, rawU));

  let y: number;
  if (prevNode.isRail && nextNode.isRail) {
    // SLIDE_RAIL: glide smoothly along neon rail surface with slight hover
    y = 0.08 + Math.sin(u * Math.PI) * 0.06;
  } else {
    const basePeak = Math.min(2.8, Math.max(0.95, duration * 4.2));
    const peakHeight = prevNode.isSpring ? basePeak * 2.25 : basePeak;
    y = 4 * peakHeight * u * (1 - u);
  }

  const z = prevNode.zPos + (nextNode.zPos - prevNode.zPos) * u;
  const clampedX = Math.max(
    -GAME_CONFIG.LANE_HALF_WIDTH,
    Math.min(GAME_CONFIG.LANE_HALF_WIDTH, currentBallX)
  );
  // In MIRROR_SPLIT mode, single finger controls symmetrical spread of twin balls!
  const dualSplitOffset = dualActive ? Math.max(0.65, Math.abs(clampedX)) : 0;

  return {
    x: dualActive ? 0 : clampedX,
    y,
    z,
    normalizedProgress: u,
    dualSplitOffset,
    isSpringArc: prevNode.isSpring,
    isRailGlide: prevNode.isRail && nextNode.isRail,
  };
}
