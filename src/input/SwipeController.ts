import { GAME_CONFIG } from '../config/gameConfig';

export const PIANO_LANE_X = [-2.3, -1.15, 0, 1.15, 2.3] as const;

export class SwipeController {
  private activePointerId: number | null = null;
  private lastClientX = 0;
  private ballX = 0;
  private sensitivity: number = GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY;
  private enabled = false;
  private keys = { left: false, right: false, hold: false };
  private heldPianoKeys = new Set<number>();
  private pointerLane = -1;
  private lastPressMs = 0;

  constructor(private readonly targetEl: HTMLElement) {
    this.bind();
  }

  setSensitivity(v: number): void {
    this.sensitivity = Math.max(
      GAME_CONFIG.MIN_SWIPE_SENSITIVITY,
      Math.min(GAME_CONFIG.MAX_SWIPE_SENSITIVITY, v)
    );
  }

  getSensitivity(): number {
    return this.sensitivity;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.activePointerId = null;
      this.pointerLane = -1;
      this.heldPianoKeys.clear();
      this.keys.left = false;
      this.keys.right = false;
      this.keys.hold = false;
    }
  }

  setBallX(x: number): void {
    this.ballX = Math.max(
      -GAME_CONFIG.LANE_HALF_WIDTH,
      Math.min(GAME_CONFIG.LANE_HALF_WIDTH, x)
    );
  }

  getBallX(): number {
    return this.ballX;
  }

  pressPianoLane(laneIdx: number): void {
    if (!this.enabled) return;
    const clamped = Math.max(0, Math.min(4, laneIdx));
    this.pointerLane = clamped;
    this.lastPressMs = performance.now();
    this.setBallX(PIANO_LANE_X[clamped]);
  }

  releasePianoLane(): void {
    this.pointerLane = -1;
  }

  isHolding(): boolean {
    return (
      this.activePointerId !== null ||
      this.pointerLane >= 0 ||
      this.heldPianoKeys.size > 0 ||
      this.keys.hold
    );
  }

  wasPressedWithin(ms: number): boolean {
    return performance.now() - this.lastPressMs <= ms;
  }

  getActiveLane(): number {
    if (this.pointerLane >= 0) return this.pointerLane;
    if (this.heldPianoKeys.size > 0) {
      let last = -1;
      for (const k of this.heldPianoKeys) last = k;
      return last;
    }
    if (this.activePointerId !== null || this.keys.hold) {
      return Math.max(0, Math.min(4, Math.round(((this.ballX + 2.3) / 4.6) * 4)));
    }
    return -1;
  }

  updateKeyboard(dtSec: number): void {
    if (!this.enabled) return;
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (dir !== 0) {
      this.lastPressMs = performance.now();
      this.setBallX(this.ballX + dir * dtSec * 8.2 * this.sensitivity);
    }
  }

  private mapKeyToPianoLane(code: string): number {
    if (code === 'KeyD' || code === 'Digit1') return 0;
    if (code === 'KeyF' || code === 'Digit2') return 1;
    if (code === 'Space' || code === 'Digit3') return 2;
    if (code === 'KeyJ' || code === 'Digit4') return 3;
    if (code === 'KeyK' || code === 'Digit5') return 4;
    return -1;
  }

  private bind(): void {
    this.targetEl.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if ((e.target as HTMLElement)?.closest('button, input, select, #nb-piano-deck')) return;
      this.activePointerId = e.pointerId;
      this.lastClientX = e.clientX;
      this.lastPressMs = performance.now();
      try {
        this.targetEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    });

    this.targetEl.addEventListener('pointermove', (e) => {
      if (!this.enabled || e.pointerId !== this.activePointerId) return;
      const dxPx = e.clientX - this.lastClientX;
      this.lastClientX = e.clientX;
      const stageW = Math.max(260, this.targetEl.clientWidth);
      const normDx = dxPx / stageW;
      const worldDelta = normDx * (GAME_CONFIG.LANE_HALF_WIDTH * 2.2) * this.sensitivity;
      this.setBallX(this.ballX + worldDelta);
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId === this.activePointerId) {
        this.activePointerId = null;
      }
    };
    this.targetEl.addEventListener('pointerup', release);
    this.targetEl.addEventListener('pointercancel', release);

    window.addEventListener('keydown', (e) => {
      const pianoLane = this.mapKeyToPianoLane(e.code);
      if (pianoLane >= 0) {
        if (!this.heldPianoKeys.has(pianoLane)) {
          this.lastPressMs = performance.now();
        }
        this.heldPianoKeys.add(pianoLane);
        if (this.enabled) this.setBallX(PIANO_LANE_X[pianoLane]);
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
      if (e.code === 'ArrowRight') this.keys.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (!this.keys.hold) this.lastPressMs = performance.now();
        this.keys.hold = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      const pianoLane = this.mapKeyToPianoLane(e.code);
      if (pianoLane >= 0) {
        this.heldPianoKeys.delete(pianoLane);
        return;
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
      if (e.code === 'ArrowRight') this.keys.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.keys.hold = false;
    });
  }
}
