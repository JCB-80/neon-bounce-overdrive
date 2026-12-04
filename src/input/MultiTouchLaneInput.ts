export interface LaneInputCallbacks {
  onLanePress: (lane: 0 | 1 | 2) => void;
  onLaneFlick: (lane: 0 | 1 | 2) => void;
  onLaneRelease: (lane: 0 | 1 | 2) => void;
}

interface ActiveTouch {
  lane: 0 | 1 | 2;
  startX: number;
  startY: number;
  flicked: boolean;
}

/**
 * True 3-Finger Simultaneous Multi-Touch Lane Controller for Portrait Phones (9:16)
 * + PC Keyboard support: D / Space(or F) / K  or  ArrowLeft / ArrowDown / ArrowRight  or  1 / 2 / 3
 */
export class MultiTouchLaneInput {
  private enabled = false;
  private readonly touches = new Map<number, ActiveTouch>();
  private readonly heldKeys = new Set<0 | 1 | 2>();

  constructor(
    private readonly stageEl: HTMLElement,
    private readonly cb: LaneInputCallbacks
  ) {
    this.bind();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.touches.clear();
      this.heldKeys.clear();
    }
  }

  isLaneHeld(lane: 0 | 1 | 2): boolean {
    if (this.heldKeys.has(lane)) return true;
    for (const t of this.touches.values()) {
      if (t.lane === lane) return true;
    }
    return false;
  }

  getHeldLanes(): [boolean, boolean, boolean] {
    return [this.isLaneHeld(0), this.isLaneHeld(1), this.isLaneHeld(2)];
  }

  private laneFromClientX(clientX: number): 0 | 1 | 2 {
    const rect = this.stageEl.getBoundingClientRect();
    const rel = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.floor(rel * 3);
    return (idx < 0 ? 0 : idx > 2 ? 2 : idx) as 0 | 1 | 2;
  }

  private mapKeyToLane(code: string): 0 | 1 | 2 | -1 {
    // Right-hand Index(J)/Middle(K)/Ring(L), Left-hand A/S/D, Arrow keys, or 1/2/3
    if (code === 'KeyJ' || code === 'KeyA' || code === 'ArrowLeft' || code === 'Digit1') return 0;
    if (code === 'KeyK' || code === 'KeyS' || code === 'Space' || code === 'ArrowDown' || code === 'Digit2') return 1;
    if (code === 'KeyL' || code === 'KeyD' || code === 'ArrowRight' || code === 'Digit3') return 2;
    return -1;
  }

  private bind(): void {
    this.stageEl.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if ((e.target as HTMLElement)?.closest('button, input, select')) return;
      const lane = this.laneFromClientX(e.clientX);
      this.touches.set(e.pointerId, {
        lane,
        startX: e.clientX,
        startY: e.clientY,
        flicked: false,
      });
      try {
        this.stageEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.cb.onLanePress(lane);
    });

    this.stageEl.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      const dx = e.clientX - t.startX;
      const dy = e.clientY - t.startY;
      const dist = Math.hypot(dx, dy);
      if (!t.flicked && dist >= 22) {
        t.flicked = true;
        this.cb.onLaneFlick(t.lane);
      }
    });

    const endPointer = (e: PointerEvent) => {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      this.touches.delete(e.pointerId);
      if (!this.isLaneHeld(t.lane)) {
        this.cb.onLaneRelease(t.lane);
      }
    };
    this.stageEl.addEventListener('pointerup', endPointer);
    this.stageEl.addEventListener('pointercancel', endPointer);

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        // Global flick assist on PC keyboard
        for (const l of [0, 1, 2] as const) this.cb.onLaneFlick(l);
        return;
      }
      const lane = this.mapKeyToLane(e.code);
      if (lane === -1 || this.heldKeys.has(lane)) return;
      this.heldKeys.add(lane);
      this.cb.onLanePress(lane);
    });

    window.addEventListener('keyup', (e) => {
      const lane = this.mapKeyToLane(e.code);
      if (lane === -1 || !this.heldKeys.has(lane)) return;
      this.heldKeys.delete(lane);
      if (!this.isLaneHeld(lane)) {
        this.cb.onLaneRelease(lane);
      }
    });
  }
}
