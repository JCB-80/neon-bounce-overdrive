import { GAME_CONFIG } from '../config/gameConfig';

export class SwipeController {
  private activePointerId: number | null = null;
  private lastClientX = 0;
  private ballX = 0;
  private sensitivity: number = GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY;
  private enabled = false;
  private keys = { left: false, right: false, hold: false };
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

  isHolding(): boolean {
    return this.activePointerId !== null || this.keys.hold;
  }

  wasPressedWithin(ms: number): boolean {
    return performance.now() - this.lastPressMs <= ms;
  }

  updateKeyboard(dtSec: number): void {
    if (!this.enabled) return;
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    if (dir !== 0) {
      this.setBallX(this.ballX + dir * dtSec * 8.2 * this.sensitivity);
    }
  }

  private bind(): void {
    this.targetEl.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if ((e.target as HTMLElement)?.closest('button, input, select')) return;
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
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = true;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (!this.keys.hold) this.lastPressMs = performance.now();
        this.keys.hold = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.keys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.keys.right = false;
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') this.keys.hold = false;
    });
  }
}
