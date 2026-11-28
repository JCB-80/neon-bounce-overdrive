import { GAME_CONFIG } from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';

export class FeverDirector {
  private gauge = 0;
  private active = false;
  private remainSec = 0;

  constructor(private readonly bus: EventBus) {}

  reset(): void {
    this.gauge = 0;
    this.active = false;
    this.remainSec = 0;
    this.bus.emit('fever:changed', { active: false, gauge: 0, multiplier: 1 });
  }

  addGauge(delta: number): boolean {
    if (this.active) {
      if (delta < 0) {
        this.remainSec = Math.max(0, this.remainSec - 1.5);
      }
      return false;
    }
    this.gauge = Math.max(0, Math.min(GAME_CONFIG.FEVER_THRESHOLD, this.gauge + delta));
    if (this.gauge >= GAME_CONFIG.FEVER_THRESHOLD) {
      this.active = true;
      this.remainSec = 7.5;
      this.bus.emit('fever:changed', { active: true, gauge: 100, multiplier: 2 });
      return true;
    }
    this.bus.emit('fever:changed', { active: false, gauge: this.gauge, multiplier: 1 });
    return false;
  }

  update(dtSec: number): void {
    if (!this.active) return;
    this.remainSec -= dtSec;
    this.gauge = Math.max(0, (this.remainSec / 7.5) * 100);
    if (this.remainSec <= 0) {
      this.active = false;
      this.gauge = 0;
      this.bus.emit('fever:changed', { active: false, gauge: 0, multiplier: 1 });
    }
  }

  isActive(): boolean {
    return this.active;
  }

  getGauge(): number {
    return this.gauge;
  }

  getMultiplier(): number {
    return this.active ? 2 : 1;
  }
}
