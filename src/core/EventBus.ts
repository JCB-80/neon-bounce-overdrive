import type { JudgeGrade } from '../gameplay/LandingJudge';
import type { GameStateId } from './StateMachine';

export interface GameEventMap {
  'state:changed': { from: GameStateId; to: GameStateId };
  'landing:judged': {
    grade: JudgeGrade;
    x: number;
    z: number;
    combo: number;
    scoreDelta: number;
    isSpring: boolean;
    isSplit: boolean;
    isRail: boolean;
    dodgedGlitch?: boolean;
  };
  'glitch:hit': { x: number; z: number };
  'shield:blocked': { remainShields: number };
  'fever:changed': { active: boolean; gauge: number; multiplier: number };
  'beat:pulse': { intensity: number };
  'hud:update': {
    score: number;
    combo: number;
    maxCombo: number;
    progress: number;
    feverGauge: number;
    feverActive: boolean;
    life: number;
    maxLife: number;
    shields: number;
    speedMult: number;
    ghostDelta: number | null;
    actionPrompt: 'NONE' | 'HOLD_SLIDE' | 'HOLD_WARNING' | 'BEAT_JUMP';
    holdCharge: number;
  };
  'run:miss': { canFreeRevive: boolean; canReviveMore: boolean; songTimeSec: number };
  'run:complete': {
    trackId: string;
    cleared: boolean;
    score: number;
    maxCombo: number;
    perfects: number;
    greats: number;
    saves: number;
    gemsEarned: number;
    wonGhost: boolean | null;
  };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<Handler<unknown>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as Handler<unknown>);
    return () => {
      set?.delete(handler as Handler<unknown>);
    };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Handler<GameEventMap[K]>)(payload);
    }
  }
}
