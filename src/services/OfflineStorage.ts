import { GAME_CONFIG } from '../config/gameConfig';
import type { GhostSample } from '../modes/GhostRaceMode';

export interface PlayerSaveData {
  gems: number;
  adFreePass: boolean;
  equippedSkin: string;
  unlockedSkins: string[];
  syncOffsetSec: number;
  swipeSensitivity: number;
  highScores: Record<string, number>;
  bestGhosts: Record<string, GhostSample[]>;
}

const STORAGE_KEY = 'neon_bounce_overdrive_save_v1';

export class OfflineStorage {
  private data: PlayerSaveData;

  constructor() {
    this.data = this.load();
  }

  private load(): PlayerSaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
        return {
          gems: typeof parsed.gems === 'number' ? parsed.gems : 120,
          adFreePass: !!parsed.adFreePass,
          equippedSkin: parsed.equippedSkin || 'cyber_core',
          unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : ['cyber_core'],
          syncOffsetSec: typeof parsed.syncOffsetSec === 'number' ? parsed.syncOffsetSec : 0,
          swipeSensitivity:
            typeof parsed.swipeSensitivity === 'number'
              ? parsed.swipeSensitivity
              : GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
          highScores: parsed.highScores || {},
          bestGhosts: parsed.bestGhosts || {},
        };
      }
    } catch {
      // ignore corrupt storage
    }
    return {
      gems: 120,
      adFreePass: false,
      equippedSkin: 'cyber_core',
      unlockedSkins: ['cyber_core'],
      syncOffsetSec: 0,
      swipeSensitivity: GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
      highScores: {},
      bestGhosts: {},
    };
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore quota
    }
  }

  getSave(): PlayerSaveData {
    return this.data;
  }

  addGems(amount: number): number {
    this.data.gems = Math.max(0, this.data.gems + amount);
    this.persist();
    return this.data.gems;
  }

  unlockOrEquipSkin(skinId: string, price: number): boolean {
    if (this.data.unlockedSkins.includes(skinId)) {
      this.data.equippedSkin = skinId;
      this.persist();
      return true;
    }
    if (this.data.gems < price) return false;
    this.data.gems -= price;
    this.data.unlockedSkins.push(skinId);
    this.data.equippedSkin = skinId;
    this.persist();
    return true;
  }

  setSyncOffset(sec: number): void {
    this.data.syncOffsetSec = sec;
    this.persist();
  }

  setSwipeSensitivity(v: number): void {
    this.data.swipeSensitivity = v;
    this.persist();
  }

  recordTrackResult(trackId: string, score: number, ghost: GhostSample[]): boolean {
    const prev = this.data.highScores[trackId] || 0;
    if (score > prev) {
      this.data.highScores[trackId] = score;
      if (ghost.length > 8) this.data.bestGhosts[trackId] = ghost;
      this.persist();
      return true;
    }
    return false;
  }

  getBestGhost(trackId: string): GhostSample[] | null {
    return this.data.bestGhosts[trackId] || null;
  }
}
