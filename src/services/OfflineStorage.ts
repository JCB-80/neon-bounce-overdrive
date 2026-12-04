import { GAME_CONFIG, type StageDecorId } from '../config/gameConfig';
import type { GhostSample } from '../modes/GhostRaceMode';

export interface PlayerSaveData {
  gems: number;
  adFreePass: boolean;
  shields: number;
  reviveTickets: number;
  lastFreeGemMs: number;
  freeGemDateKey: string;
  freeGemDailyCount: number;
  equippedSkin: string;
  unlockedSkins: string[];
  unlockedDecors: StageDecorId[];
  equippedDecors: StageDecorId[];
  syncOffsetSec: number;
  swipeSensitivity: number;
  noteSpeed: number;
  highScores: Record<string, number>;
  bestGhosts: Record<string, GhostSample[]>;
}

const STORAGE_KEY = 'neon_bounce_overdrive_save_v1';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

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
          shields: typeof parsed.shields === 'number' ? parsed.shields : 1,
          reviveTickets: typeof parsed.reviveTickets === 'number' ? parsed.reviveTickets : 1,
          lastFreeGemMs: typeof parsed.lastFreeGemMs === 'number' ? parsed.lastFreeGemMs : 0,
          freeGemDateKey: typeof parsed.freeGemDateKey === 'string' ? parsed.freeGemDateKey : todayKey(),
          freeGemDailyCount: typeof parsed.freeGemDailyCount === 'number' ? parsed.freeGemDailyCount : 0,
          equippedSkin: parsed.equippedSkin || 'cyber_core',
          unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : ['cyber_core'],
          unlockedDecors: Array.isArray(parsed.unlockedDecors) ? parsed.unlockedDecors : [],
          equippedDecors: Array.isArray(parsed.equippedDecors) ? parsed.equippedDecors : [],
          syncOffsetSec: typeof parsed.syncOffsetSec === 'number' ? parsed.syncOffsetSec : 0,
          swipeSensitivity:
            typeof parsed.swipeSensitivity === 'number'
              ? parsed.swipeSensitivity
              : GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
          noteSpeed: typeof parsed.noteSpeed === 'number' ? parsed.noteSpeed : 9.5,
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
      shields: 1,
      reviveTickets: 1,
      lastFreeGemMs: 0,
      freeGemDateKey: todayKey(),
      freeGemDailyCount: 0,
      equippedSkin: 'cyber_core',
      unlockedSkins: ['cyber_core'],
      unlockedDecors: [],
      equippedDecors: [],
      syncOffsetSec: 0,
      swipeSensitivity: GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
      noteSpeed: 9.5,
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

  spendGems(amount: number): boolean {
    if (this.data.gems < amount) return false;
    this.data.gems -= amount;
    this.persist();
    return true;
  }

  activateRemoveAds(bonusGems = 100): void {
    this.data.adFreePass = true;
    this.data.gems += bonusGems;
    this.persist();
  }

  activateVipPass(bonusGems = 500): void {
    this.data.adFreePass = true;
    this.data.gems += bonusGems;
    this.data.shields += 3;
    this.data.reviveTickets += 3;
    if (!this.data.unlockedSkins.includes('vip_solaris')) {
      this.data.unlockedSkins.push('vip_solaris');
    }
    this.data.equippedSkin = 'vip_solaris';
    this.unlockAndEquipDecors(['woofer_speaker', 'club_spotlights']);
    this.persist();
  }

  activateConcertPack(bonusGems = 200): void {
    this.data.gems += bonusGems;
    this.unlockAndEquipDecors(['woofer_speaker', 'club_spotlights', 'side_equalizer']);
    this.persist();
  }

  private unlockAndEquipDecors(ids: StageDecorId[]): void {
    for (const id of ids) {
      if (!this.data.unlockedDecors.includes(id)) this.data.unlockedDecors.push(id);
      if (!this.data.equippedDecors.includes(id)) this.data.equippedDecors.push(id);
    }
  }

  buyOrToggleDecor(id: StageDecorId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedDecors.includes(id)) {
      const idx = this.data.equippedDecors.indexOf(id);
      if (idx >= 0) {
        this.data.equippedDecors.splice(idx, 1);
        this.persist();
        return { ok: true, msg: '배치를 해제했습니다.' };
      }
      this.data.equippedDecors.push(id);
      this.persist();
      return { ok: true, msg: '스테이지 주변에 배치했습니다!' };
    }
    if (this.data.gems < priceGems) {
      return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    }
    this.data.gems -= priceGems;
    this.data.unlockedDecors.push(id);
    this.data.equippedDecors.push(id);
    this.persist();
    return { ok: true, msg: '구매 및 스테이지 배치 완료!' };
  }

  addShields(qty: number): void {
    this.data.shields = Math.max(0, this.data.shields + qty);
    this.persist();
  }

  buyConsumable(kind: 'shield' | 'revive', priceGems: number, qty = 1): boolean {
    if (this.data.gems < priceGems) return false;
    this.data.gems -= priceGems;
    if (kind === 'shield') this.data.shields += qty;
    else this.data.reviveTickets += qty;
    this.persist();
    return true;
  }

  consumeShield(): boolean {
    if (this.data.shields <= 0) return false;
    this.data.shields--;
    this.persist();
    return true;
  }

  consumeReviveTicket(): boolean {
    if (this.data.reviveTickets <= 0) return false;
    this.data.reviveTickets--;
    this.persist();
    return true;
  }

  getFreeGemStatus(): { ok: boolean; remainSec: number; remainToday: number } {
    const today = todayKey();
    if (this.data.freeGemDateKey !== today) {
      this.data.freeGemDateKey = today;
      this.data.freeGemDailyCount = 0;
      this.persist();
    }
    const remainToday = Math.max(0, GAME_CONFIG.FREE_GEM_DAILY_LIMIT - this.data.freeGemDailyCount);
    const elapsedSec = (Date.now() - this.data.lastFreeGemMs) / 1000;
    const remainSec = Math.max(0, Math.ceil(GAME_CONFIG.FREE_GEM_COOLDOWN_SEC - elapsedSec));
    return { ok: remainToday > 0 && remainSec <= 0, remainSec, remainToday };
  }

  claimFreeGemReward(): boolean {
    const st = this.getFreeGemStatus();
    if (!st.ok) return false;
    this.data.gems += GAME_CONFIG.FREE_GEM_REWARD_AMOUNT;
    this.data.freeGemDailyCount++;
    this.data.lastFreeGemMs = Date.now();
    this.persist();
    return true;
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

  setNoteSpeed(v: number): void {
    this.data.noteSpeed = Math.max(6.0, Math.min(12.0, v));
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
