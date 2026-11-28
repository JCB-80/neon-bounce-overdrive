import type { EventBus } from './EventBus';

export type GameStateId =
  | 'LOBBY'
  | 'CALIBRATE'
  | 'PLAYING'
  | 'FEVER'
  | 'REVIVE_PROMPT'
  | 'RESULT';

export class StateMachine {
  private current: GameStateId = 'LOBBY';

  constructor(private readonly bus: EventBus) {}

  get state(): GameStateId {
    return this.current;
  }

  transition(next: GameStateId): void {
    if (this.current === next) return;
    const prev = this.current;
    this.current = next;
    this.bus.emit('state:changed', { from: prev, to: next });
  }

  isPlaying(): boolean {
    return this.current === 'PLAYING' || this.current === 'FEVER';
  }
}
