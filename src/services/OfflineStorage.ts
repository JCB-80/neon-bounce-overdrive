import {
  GAME_CONFIG,
  SEASON_PASS_TIERS,
  type BeamShapeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
} from '../config/gameConfig';
import type { GhostSample } from '../modes/GhostRaceMode';

export interface PlayerSaveData {
  gems: number;
  adFreePass: boolean;
  seasonPassPremium: boolean;
  seasonXp: number;
  claimedFreeTiers: number[];
  claimedPremTiers: number[];
  firstGemPurchaseDone: boolean;
  emergencyOfferUsed: boolean;
  shields: number;
  reviveTickets: number;
  lastFreeGemMs: number;
  freeGemDateKey: string;
  freeGemDailyCount: number;
  equippedSkin: string;
  unlockedSkins: string[];
  equippedNoteSkin: NoteSkinId;
  unlockedNoteSkins: NoteSkinId[];
  equippedHitSound: HitSoundPackId;
  unlockedHitSounds: HitSoundPackId[];
  equippedHitEffect: HitEffectId;
  unlockedHitEffects: HitEffectId[];
  equippedBeamShape: BeamShapeId;
  unlockedBeamShapes: BeamShapeId[];
  equippedTitle: ProfileTitleId;
  unlockedTitles: ProfileTitleId[];
  unlockedDecors: StageDecorId[];
  equippedDecors: StageDecorId[];
  syncOffsetSec: number;
  swipeSensitivity: number;
  noteSpeed: number;
  highScores: Record<string, number>;
  clearedStages: number[];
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
          seasonPassPremium: !!parsed.seasonPassPremium,
          seasonXp: typeof parsed.seasonXp === 'number' ? parsed.seasonXp : 0,
          claimedFreeTiers: Array.isArray(parsed.claimedFreeTiers) ? parsed.claimedFreeTiers : [],
          claimedPremTiers: Array.isArray(parsed.claimedPremTiers) ? parsed.claimedPremTiers : [],
          firstGemPurchaseDone: !!parsed.firstGemPurchaseDone,
          emergencyOfferUsed: !!parsed.emergencyOfferUsed,
          shields: typeof parsed.shields === 'number' ? parsed.shields : 1,
          reviveTickets: typeof parsed.reviveTickets === 'number' ? parsed.reviveTickets : 1,
          lastFreeGemMs: typeof parsed.lastFreeGemMs === 'number' ? parsed.lastFreeGemMs : 0,
          freeGemDateKey: typeof parsed.freeGemDateKey === 'string' ? parsed.freeGemDateKey : todayKey(),
          freeGemDailyCount: typeof parsed.freeGemDailyCount === 'number' ? parsed.freeGemDailyCount : 0,
          equippedSkin: parsed.equippedSkin || 'cyber_core',
          unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : ['cyber_core'],
          equippedNoteSkin: (parsed.equippedNoteSkin as NoteSkinId) || 'classic_neon',
          unlockedNoteSkins: Array.isArray(parsed.unlockedNoteSkins) ? parsed.unlockedNoteSkins : ['classic_neon'],
          equippedHitSound: (parsed.equippedHitSound as HitSoundPackId) || 'piano_soft',
          unlockedHitSounds: Array.isArray(parsed.unlockedHitSounds) ? parsed.unlockedHitSounds : ['piano_soft'],
          equippedHitEffect: (parsed.equippedHitEffect as HitEffectId) || 'neon_ring',
          unlockedHitEffects: Array.isArray(parsed.unlockedHitEffects) ? parsed.unlockedHitEffects : ['neon_ring'],
          equippedBeamShape: (parsed.equippedBeamShape as BeamShapeId) || 'classic_beam',
          unlockedBeamShapes: Array.isArray(parsed.unlockedBeamShapes) ? parsed.unlockedBeamShapes : ['classic_beam'],
          equippedTitle: (parsed.equippedTitle as ProfileTitleId) || 'none',
          unlockedTitles: Array.isArray(parsed.unlockedTitles) ? parsed.unlockedTitles : ['none'],
          unlockedDecors: Array.isArray(parsed.unlockedDecors) ? parsed.unlockedDecors : [],
          equippedDecors: Array.isArray(parsed.equippedDecors) ? parsed.equippedDecors : [],
          syncOffsetSec: typeof parsed.syncOffsetSec === 'number' ? parsed.syncOffsetSec : 0,
          swipeSensitivity:
            typeof parsed.swipeSensitivity === 'number'
              ? parsed.swipeSensitivity
              : GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
          noteSpeed: typeof parsed.noteSpeed === 'number' ? parsed.noteSpeed : 9.5,
          highScores: parsed.highScores || {},
          clearedStages: Array.isArray(parsed.clearedStages) ? parsed.clearedStages : [],
          bestGhosts: parsed.bestGhosts || {},
        };
      }
    } catch {
      // ignore corrupt storage
    }
    return {
      gems: 0,
      adFreePass: false,
      seasonPassPremium: false,
      seasonXp: 0,
      claimedFreeTiers: [],
      claimedPremTiers: [],
      firstGemPurchaseDone: false,
      emergencyOfferUsed: false,
      shields: 1,
      reviveTickets: 1,
      lastFreeGemMs: 0,
      freeGemDateKey: todayKey(),
      freeGemDailyCount: 0,
      equippedSkin: 'cyber_core',
      unlockedSkins: ['cyber_core'],
      equippedNoteSkin: 'classic_neon',
      unlockedNoteSkins: ['classic_neon'],
      equippedHitSound: 'piano_soft',
      unlockedHitSounds: ['piano_soft'],
      equippedHitEffect: 'neon_ring',
      unlockedHitEffects: ['neon_ring'],
      equippedBeamShape: 'classic_beam',
      unlockedBeamShapes: ['classic_beam'],
      equippedTitle: 'none',
      unlockedTitles: ['none'],
      unlockedDecors: [],
      equippedDecors: [],
      syncOffsetSec: 0,
      swipeSensitivity: GAME_CONFIG.DEFAULT_SWIPE_SENSITIVITY,
      noteSpeed: 9.5,
      highScores: {},
      clearedStages: [],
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
    if (!this.data.unlockedHitEffects.includes('holo_shockwave')) {
      this.data.unlockedHitEffects.push('holo_shockwave');
    }
    this.data.equippedHitEffect = 'holo_shockwave';
    if (!this.data.unlockedBeamShapes.includes('aurora_flame')) {
      this.data.unlockedBeamShapes.push('aurora_flame');
    }
    this.data.equippedBeamShape = 'aurora_flame';
    if (!this.data.unlockedTitles.includes('vip_legend')) {
      this.data.unlockedTitles.push('vip_legend');
    }
    this.data.equippedTitle = 'vip_legend';
    this.persist();
  }

  activateConcertPack(bonusGems = 200): void {
    this.data.gems += bonusGems;
    this.unlockAndEquipDecors(['woofer_speaker', 'club_spotlights', 'side_equalizer']);
    if (!this.data.unlockedHitEffects.includes('gold_fireworks')) {
      this.data.unlockedHitEffects.push('gold_fireworks');
    }
    this.data.equippedHitEffect = 'gold_fireworks';
    this.persist();
  }

  activateSeasonPass(bonusGems = 100): void {
    this.data.seasonPassPremium = true;
    this.data.gems += bonusGems;
    if (!this.data.unlockedTitles.includes('stage_king')) {
      this.data.unlockedTitles.push('stage_king');
    }
    this.data.equippedTitle = 'stage_king';
    this.persist();
  }

  activateEmergencyPack(): void {
    this.data.emergencyOfferUsed = true;
    this.data.shields += 5;
    this.data.reviveTickets += 3;
    this.persist();
  }

  markFirstGemPurchase(): boolean {
    if (this.data.firstGemPurchaseDone) return false;
    this.data.firstGemPurchaseDone = true;
    this.persist();
    return true;
  }

  addSeasonXp(xp: number): number {
    this.data.seasonXp = Math.max(0, this.data.seasonXp + xp);
    this.persist();
    return this.data.seasonXp;
  }

  claimSeasonTier(level: number, isPrem: boolean): { ok: boolean; msg: string } {
    const tier = SEASON_PASS_TIERS.find((t) => t.level === level);
    if (!tier) return { ok: false, msg: '단계를 찾을 수 없습니다.' };
    if (this.data.seasonXp < tier.xpRequired) return { ok: false, msg: `XP 부족 (${this.data.seasonXp}/${tier.xpRequired})` };
    if (isPrem) {
      if (!this.data.seasonPassPremium) return { ok: false, msg: '프리미엄 시즌 패스 구매 후 수령 가능합니다.' };
      if (this.data.claimedPremTiers.includes(level)) return { ok: false, msg: '이미 수령했습니다.' };
      this.data.claimedPremTiers.push(level);
      if (tier.premGems > 0) this.data.gems += tier.premGems;
      if (tier.premUnlock) {
        if (tier.premUnlock.kind === 'decor') {
          this.unlockAndEquipDecors([tier.premUnlock.id as StageDecorId]);
        } else if (tier.premUnlock.kind === 'noteSkin') {
          const id = tier.premUnlock.id as NoteSkinId;
          if (!this.data.unlockedNoteSkins.includes(id)) this.data.unlockedNoteSkins.push(id);
          this.data.equippedNoteSkin = id;
        } else if (tier.premUnlock.kind === 'sound') {
          const id = tier.premUnlock.id as HitSoundPackId;
          if (!this.data.unlockedHitSounds.includes(id)) this.data.unlockedHitSounds.push(id);
          this.data.equippedHitSound = id;
        }
      }
      this.persist();
      return { ok: true, msg: `프리미엄 Lv.${level} 보상(${tier.premLabel}) 수령 완료!` };
    }
    if (this.data.claimedFreeTiers.includes(level)) return { ok: false, msg: '이미 수령했습니다.' };
    this.data.claimedFreeTiers.push(level);
    this.data.gems += tier.freeGems;
    this.persist();
    return { ok: true, msg: `무료 Lv.${level} 보상(${tier.freeLabel}) 수령 완료!` };
  }

  buyOrEquipNoteSkin(id: NoteSkinId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedNoteSkins.includes(id)) {
      this.data.equippedNoteSkin = id;
      this.persist();
      return { ok: true, msg: '노트 스킨을 장착했습니다!' };
    }
    if (this.data.gems < priceGems) return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    this.data.gems -= priceGems;
    this.data.unlockedNoteSkins.push(id);
    this.data.equippedNoteSkin = id;
    this.persist();
    return { ok: true, msg: '노트 스킨 구매 & 장착 완료!' };
  }

  buyOrEquipHitSound(id: HitSoundPackId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedHitSounds.includes(id)) {
      this.data.equippedHitSound = id;
      this.persist();
      return { ok: true, msg: '타격음 팩을 적용했습니다!' };
    }
    if (this.data.gems < priceGems) return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    this.data.gems -= priceGems;
    this.data.unlockedHitSounds.push(id);
    this.data.equippedHitSound = id;
    this.persist();
    return { ok: true, msg: '타격음 팩 구매 & 적용 완료!' };
  }

  buyOrEquipHitEffect(id: HitEffectId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedHitEffects.includes(id)) {
      this.data.equippedHitEffect = id;
      this.persist();
      return { ok: true, msg: '히트 이펙트를 적용했습니다!' };
    }
    if (this.data.gems < priceGems) return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    this.data.gems -= priceGems;
    this.data.unlockedHitEffects.push(id);
    this.data.equippedHitEffect = id;
    this.persist();
    return { ok: true, msg: '히트 이펙트 구매 & 적용 완료!' };
  }

  buyOrEquipBeamShape(id: BeamShapeId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedBeamShapes.includes(id)) {
      this.data.equippedBeamShape = id;
      this.persist();
      return { ok: true, msg: '빛기둥 모양을 적용했습니다!' };
    }
    if (this.data.gems < priceGems) return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    this.data.gems -= priceGems;
    this.data.unlockedBeamShapes.push(id);
    this.data.equippedBeamShape = id;
    this.persist();
    return { ok: true, msg: '빛기둥 모양 구매 & 적용 완료!' };
  }

  buyOrEquipTitle(id: ProfileTitleId, priceGems: number): { ok: boolean; msg: string } {
    if (this.data.unlockedTitles.includes(id)) {
      this.data.equippedTitle = id;
      this.persist();
      return { ok: true, msg: '랭킹 칭호 프레임을 적용했습니다!' };
    }
    if (this.data.gems < priceGems) return { ok: false, msg: `젬이 부족합니다! (필요: 💎 ${priceGems})` };
    this.data.gems -= priceGems;
    this.data.unlockedTitles.push(id);
    this.data.equippedTitle = id;
    this.persist();
    return { ok: true, msg: '랭킹 칭호 프레임 구매 & 적용 완료!' };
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

  markStageCleared(stageNo: number): void {
    if (stageNo <= 0) return;
    if (!this.data.clearedStages.includes(stageNo)) {
      this.data.clearedStages.push(stageNo);
      this.data.clearedStages.sort((a, b) => a - b);
      this.persist();
    }
  }

  getMaxUnlockedStage(): number {
    let unlocked = 1;
    while (this.data.clearedStages.includes(unlocked) && unlocked < 20) {
      unlocked++;
    }
    return unlocked;
  }

  isStageUnlocked(stageNo: number): boolean {
    if (stageNo <= 1) return true;
    return stageNo <= this.getMaxUnlockedStage();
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
