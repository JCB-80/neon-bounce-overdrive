import {
  BALL_SKINS,
  BEAM_SHAPE_CATALOG,
  GAME_CONFIG,
  HIT_EFFECT_CATALOG,
  HIT_SOUND_PACKS,
  IAP_PRODUCTS,
  NOTE_SKINS,
  PROFILE_TITLE_CATALOG,
  SHOP_ITEMS,
  STAGE_DECORS,
  type BeamShapeId,
  type GameModeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
  type TrackSpec,
} from './config/gameConfig';
import { AudioMasterClock } from './core/AudioMasterClock';
import { EventBus } from './core/EventBus';
import { StateMachine } from './core/StateMachine';
import { FftBeatGenerator } from './audio/FftBeatGenerator';
import { SfxSynthesizer } from './audio/SfxSynthesizer';
import { FeverDirector } from './gameplay/FeverDirector';
import {
  evaluateSekaiTiming,
  generateSekaiChartFromAudio,
  type SekaiJudgeGrade,
  type SekaiNote,
} from './gameplay/SekaiChart';
import { MultiTouchLaneInput } from './input/MultiTouchLaneInput';
import { explainRejectedPress, type MissReason } from './gameplay/InputFeedback';
import { StageTourMode } from './modes/StageTourMode';
import { SekaiStageRenderer } from './render/SekaiStageRenderer';
import { BillingAdapter } from './services/BillingAdapter';
import { OfflineStorage } from './services/OfflineStorage';
import { ServerRankClient } from './services/ServerRankClient';
import { SocialAuthAdapter } from './services/SocialAuthAdapter';
import { MobileHudOverlay } from './ui/MobileHudOverlay';

const MAX_HP = 1000;

interface ActiveSekaiStage {
  track: TrackSpec;
  buffer: AudioBuffer;
  notes: SekaiNote[];
}

class NeonBounceSekaiApp {
  private readonly bus = new EventBus();
  private readonly fsm = new StateMachine(this.bus);
  private readonly storage = new OfflineStorage();
  private readonly billing = new BillingAdapter();
  private readonly serverRank = new ServerRankClient();
  private readonly auth = new SocialAuthAdapter();
  private readonly clock: AudioMasterClock;
  private readonly sfx: SfxSynthesizer;
  private readonly generator = new FftBeatGenerator();
  private readonly stageTour = new StageTourMode(this.generator);
  private readonly fever = new FeverDirector(this.bus);

  private readonly renderer: SekaiStageRenderer;
  private readonly input: MultiTouchLaneInput;
  private readonly hud: MobileHudOverlay;

  private activeStage: ActiveSekaiStage | null = null;
  private activeMode: GameModeId = 'STAGE_TOUR';

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfects = 0;
  private greats = 0;
  private goods = 0;
  private bads = 0;
  private misses = 0;
  private hp = MAX_HP;
  private runVipShield = 0;
  private freeReviveUsed = false;
  private revivesUsed = 0;
  private endlessLap = 0;
  private baseSpeedMult = 1.0;
  private speedMult = 1.0;
  private readonly autoPlayDemo = new URLSearchParams(window.location.search).get('autoplay') === '1';

  // 4-Tap Bluetooth Sync Calibrator state
  private calIntervalId = 0;
  private calLastBeatMs = 0;
  private calOffsets: number[] = [];

  private lastFrameMs = performance.now();

  constructor() {
    const save = this.storage.getSave();
    this.clock = new AudioMasterClock(save.syncOffsetSec);
    this.sfx = new SfxSynthesizer(this.clock);
    this.sfx.setSoundPack(save.equippedHitSound);

    const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
    const hudRoot = document.getElementById('hud-root') as HTMLElement;
    const stageEl = (document.getElementById('stage-frame') || document.body) as HTMLElement;

    this.renderer = new SekaiStageRenderer(canvas);
    this.input = new MultiTouchLaneInput(stageEl, {
      onLanePress: (lane) => this.handleLanePress(lane),
      onLaneFlick: (lane) => this.handleLaneFlick(lane),
      onLaneRelease: (lane) => this.handleLaneRelease(lane),
    });

    this.hud = new MobileHudOverlay(hudRoot, this.bus, this.storage, this.auth, this.serverRank, {
      onStartPlay: (trackId, mode) => void this.startBuiltinRun(trackId, mode),
      onCustomAudioSelected: () => {},
      onEquipOrBuySkin: (skinId, price) => this.storage.unlockOrEquipSkin(skinId, price),
      onSyncOffsetChanged: (sec) => {
        this.clock.setSyncOffset(sec);
        this.storage.setSyncOffset(sec);
      },
      onSensitivityChanged: (val) => {
        this.storage.setNoteSpeed(val);
      },
      onStartCalibrateTick: () => this.startCalibrate(),
      onStopCalibrate: () => this.stopCalibrate(),
      onCalibrateTap: () => this.handleCalibrateTap(),
      onClaimVoluntaryReward: () => this.handleClaimFreeGems(),
      onBuyIapProduct: (sku) => this.handleBuyIap(sku),
      onBuyShopItem: (itemId) => this.handleBuyShopItem(itemId),
      onBuyOrToggleDecor: (decorId) => this.handleBuyOrToggleDecor(decorId),
      onBuyOrEquipNoteSkin: (skinId) => this.handleBuyOrEquipNoteSkin(skinId),
      onBuyOrEquipHitSound: (soundId) => this.handleBuyOrEquipHitSound(soundId),
      onBuyOrEquipHitEffect: (effectId) => this.handleBuyOrEquipHitEffect(effectId),
      onBuyOrEquipBeamShape: (beamId) => this.handleBuyOrEquipBeamShape(beamId),
      onBuyOrEquipTitle: (titleId) => this.handleBuyOrEquipTitle(titleId),
      onClaimSeasonTier: (level, isPrem) => this.handleClaimSeasonTier(level, isPrem),
      onBuyEmergencyOffer: () => this.handleBuyEmergencyOffer(),
      onReviveFree: () => this.resumeFromCheckpoint('FREE'),
      onReviveTicket: () => this.resumeFromCheckpoint('TICKET'),
      onReviveGems: () => this.resumeFromCheckpoint('GEMS'),
      onReviveVoluntaryAd: () => this.handleReviveByAd(),
      onGiveUpToResult: () => this.finishRun(false),
      onReturnLobby: () => this.returnToLobby(),
      onPlayAgain: () => {
        if (this.activeStage) this.beginStage(this.activeStage, this.activeMode);
      },
    });

    this.bus.on('fever:changed', ({ active }) => {
      if (active && this.fsm.state === 'PLAYING') {
        this.fsm.transition('FEVER');
        this.sfx.playFeverStart();
      } else if (!active && this.fsm.state === 'FEVER') {
        this.fsm.transition('PLAYING');
      }
    });

    const unlockAudio = () => {
      this.clock.ensureContext();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('click', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    window.addEventListener('resize', () => this.renderer.resize());
    this.bindBillingRestore();
    requestAnimationFrame((t) => this.loop(t));
  }

  private bindBillingRestore(): void {
    window.addEventListener('pulse-billing-restore', ((ev: CustomEvent<{ sku: string; ok: boolean }>) => {
      if (!ev.detail?.ok || !ev.detail.sku) return;
      const sku = ev.detail.sku;
      const save = this.storage.getSave();
      let changed = false;
      if (sku === 'nb_remove_ads_forever' && !save.adFreePass) {
        this.storage.activateRemoveAds(0);
        changed = true;
      } else if (sku === 'nb_vip_pass_forever' && !save.adFreePass) {
        this.storage.activateVipPass(0);
        changed = true;
      } else if (sku === 'nb_concert_stage_pack' && !save.unlockedDecors.includes('woofer_speaker')) {
        this.storage.activateConcertPack(0);
        changed = true;
      } else if (sku === 'nb_season_pass_s1' && !save.seasonPassPremium) {
        this.storage.activateSeasonPass(0);
        changed = true;
      }
      if (changed) this.hud.renderLobby(false);
    }) as EventListener);
  }

  private async startBuiltinRun(trackId: string, mode: GameModeId): Promise<void> {
    const tracks = this.stageTour.getBuiltinTracks();
    const targetTrack = tracks.find((t) => t.id === trackId) || tracks[0];
    if (!this.storage.isStageUnlocked(targetTrack.stageNo)) {
      this.hud.renderLobby(false);
      return;
    }
    const ctx = this.clock.ensureContext();
    const loaded = await this.stageTour.loadBuiltinStage(ctx, trackId);
    const notes = generateSekaiChartFromAudio(
      loaded.buffer,
      loaded.track.difficulty,
      loaded.track.seed,
      loaded.track.stageNo
    );
    this.beginStage({ track: loaded.track, buffer: loaded.buffer, notes }, mode);
  }

  private beginStage(stage: ActiveSekaiStage, mode: GameModeId): void {
    this.stopCalibrate();
    this.activeStage = stage;
    this.activeMode = mode;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.greats = 0;
    this.goods = 0;
    this.bads = 0;
    this.misses = 0;
    this.hp = MAX_HP;
    this.runVipShield = this.storage.getSave().adFreePass ? 1 : 0;
    this.freeReviveUsed = false;
    this.revivesUsed = 0;
    this.endlessLap = 0;
    this.baseSpeedMult = stage.track.speedMult || 1.0;
    this.speedMult = this.baseSpeedMult;

    for (const n of stage.notes) {
      n.hit = false;
      n.missed = false;
      n.holding = false;
      n.holdCompleted = false;
      n.lastTickSec = n.timeSec;
    }

    this.fever.reset();
    this.input.setEnabled(true);
    this.clock.start(stage.buffer, 0, this.speedMult);
    this.fsm.transition('PLAYING');
  }

  private async handleClaimFreeGems(): Promise<void> {
    const st = this.storage.getFreeGemStatus();
    if (!st.ok) return;
    const isVip = this.storage.getSave().adFreePass;
    const res = await this.billing.showRewardedAd('FREE_GEMS', isVip);
    if (res.ok && this.storage.claimFreeGemReward()) {
      this.sfx.playFeverStart();
      this.hud.renderLobby();
    }
  }

  private async handleBuyIap(sku: string): Promise<string> {
    const prod = IAP_PRODUCTS.find((p) => p.sku === sku);
    if (!prod) return '상품을 찾을 수 없습니다.';
    if ((prod.kind === 'VIP_PASS' || prod.kind === 'REMOVE_ADS') && this.storage.getSave().adFreePass) {
      return '이미 광고 제거 / VIP 혜택이 활성화되어 있습니다.';
    }
    const res = await this.billing.purchaseProduct(prod);
    if (!res.ok) return res.message;
    if (prod.kind === 'VIP_PASS') {
      this.storage.activateVipPass(prod.gems);
    } else if (prod.kind === 'SEASON_PASS') {
      this.storage.activateSeasonPass(prod.gems);
    } else if (prod.kind === 'CONCERT_PACK') {
      this.storage.activateConcertPack(prod.gems);
    } else if (prod.kind === 'REMOVE_ADS') {
      this.storage.activateRemoveAds(prod.gems);
    } else {
      const isFirst = this.storage.markFirstGemPurchase();
      const awarded = isFirst ? prod.gems * 2 : prod.gems;
      this.storage.addGems(awarded);
      if (prod.bonusShields) this.storage.addShields(prod.bonusShields);
      this.sfx.playFeverStart();
      return isFirst
        ? `🔥 첫 결제 2배 보너스 적용! 💎 +${awarded.toLocaleString()} 지급 완료!`
        : res.message;
    }
    this.sfx.playFeverStart();
    return res.message;
  }

  private handleBuyOrToggleDecor(decorId: StageDecorId): string {
    const spec = STAGE_DECORS.find((d) => d.id === decorId);
    if (!spec) return '꾸미기 요소를 찾을 수 없습니다.';
    const res = this.storage.buyOrToggleDecor(decorId, spec.priceGems);
    if (res.ok) this.sfx.playFeverStart();
    return `${spec.icon} ${spec.name}: ${res.msg}`;
  }

  private handleBuyOrEquipNoteSkin(skinId: NoteSkinId): string {
    const spec = NOTE_SKINS.find((s) => s.id === skinId);
    if (!spec) return '노트 스킨을 찾을 수 없습니다.';
    const res = this.storage.buyOrEquipNoteSkin(skinId, spec.priceGems);
    if (res.ok) this.sfx.playFeverStart();
    return `${spec.icon} ${spec.name}: ${res.msg}`;
  }

  private handleBuyOrEquipHitSound(soundId: HitSoundPackId): string {
    const spec = HIT_SOUND_PACKS.find((s) => s.id === soundId);
    if (!spec) return '타격음 팩을 찾을 수 없습니다.';
    const res = this.storage.buyOrEquipHitSound(soundId, spec.priceGems);
    if (res.ok) {
      this.sfx.setSoundPack(soundId);
      this.sfx.playLanding('PERFECT', 5, false, 2);
    }
    return `${spec.icon} ${spec.name}: ${res.msg}`;
  }

  private handleBuyOrEquipHitEffect(effectId: HitEffectId): string {
    const spec = HIT_EFFECT_CATALOG.find((e) => e.id === effectId);
    if (!spec) return '히트 이펙트를 찾을 수 없습니다.';
    const res = this.storage.buyOrEquipHitEffect(effectId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return `${spec.icon} ${spec.name}: ${res.msg}`;
  }

  private handleBuyOrEquipBeamShape(beamId: BeamShapeId): string {
    const spec = BEAM_SHAPE_CATALOG.find((b) => b.id === beamId);
    if (!spec) return '빛기둥 모양을 찾을 수 없습니다.';
    const res = this.storage.buyOrEquipBeamShape(beamId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return `${spec.icon} ${spec.name}: ${res.msg}`;
  }

  private handleBuyOrEquipTitle(titleId: ProfileTitleId): string {
    const spec = PROFILE_TITLE_CATALOG.find((t) => t.id === titleId);
    if (!spec) return '칭호를 찾을 수 없습니다.';
    const res = this.storage.buyOrEquipTitle(titleId, spec.priceGems);
    if (res.ok) this.hud.renderLobby();
    return `${spec.label}: ${res.msg}`;
  }

  private handleClaimSeasonTier(level: number, isPrem: boolean): string {
    const res = this.storage.claimSeasonTier(level, isPrem);
    if (res.ok) {
      this.sfx.setSoundPack(this.storage.getSave().equippedHitSound);
      this.sfx.playFeverStart();
    }
    return res.msg;
  }

  private async handleBuyEmergencyOffer(): Promise<void> {
    if (this.storage.getSave().emergencyOfferUsed) return;
    const res = await this.billing.purchaseProduct({
      sku: 'nb_emergency_pack',
      title: '🔥 80% 긴급 탈출 팩 (실드 5 + 부활권 3)',
      desc: '1회 한정 초특가 · 즉시 라이프 100% 부활 포함',
      priceLabel: '₩1,200',
      kind: 'EMERGENCY_PACK',
      gems: 0,
    });
    if (res.ok) {
      this.storage.activateEmergencyPack();
      this.resumeFromCheckpoint('AD');
    }
  }

  private handleBuyShopItem(itemId: 'shield' | 'revive'): string {
    const spec = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!spec) return '아이템을 찾을 수 없습니다.';
    if (!this.storage.buyConsumable(itemId, spec.priceGems, 1)) {
      return `젬이 부족합니다! (필요: 💎 ${spec.priceGems})`;
    }
    this.sfx.playFeverStart();
    return `${spec.icon} ${spec.title} 구매 완료!`;
  }

  private async handleReviveByAd(): Promise<void> {
    if (this.revivesUsed >= GAME_CONFIG.MAX_REVIVES_PER_RUN) return;
    const isVip = this.storage.getSave().adFreePass;
    const res = await this.billing.showRewardedAd('REVIVE', isVip);
    if (res.ok) this.resumeFromCheckpoint('AD');
  }

  private resumeFromCheckpoint(kind: 'FREE' | 'TICKET' | 'GEMS' | 'AD'): void {
    if (!this.activeStage) return;
    if (this.revivesUsed >= GAME_CONFIG.MAX_REVIVES_PER_RUN) return;
    if (kind === 'FREE') {
      if (this.freeReviveUsed) return;
      this.freeReviveUsed = true;
    } else if (kind === 'TICKET') {
      if (!this.storage.consumeReviveTicket()) return;
    } else if (kind === 'GEMS') {
      if (!this.storage.spendGems(GAME_CONFIG.REVIVE_GEM_COST)) return;
    }
    this.revivesUsed++;
    this.hp = MAX_HP;
    const resumeAt = Math.max(0, this.clock.getSongTimeSec() - 1.2);
    for (const n of this.activeStage.notes) {
      if (n.timeSec >= resumeAt - 0.1) {
        n.hit = false;
        n.missed = false;
        n.holding = false;
        n.holdCompleted = false;
      }
    }
    this.input.setEnabled(true);
    this.clock.start(this.activeStage.buffer, resumeAt, this.speedMult);
    this.fsm.transition('PLAYING');
  }

  private finishRun(cleared = true): void {
    this.clock.stop();
    this.input.setEnabled(false);

    const diffBonus =
      this.activeStage?.track.difficulty === 'INSANE'
        ? 25
        : this.activeStage?.track.difficulty === 'HARD'
          ? 18
          : this.activeStage?.track.difficulty === 'NORMAL'
            ? 12
            : 8;
    const scoreGems = Math.min(25, Math.floor(this.score / 12000));
    const baseGems = (cleared ? 15 + diffBonus : 5) + scoreGems;
    const gemsEarned = this.storage.getSave().adFreePass ? baseGems * 2 : baseGems;
    this.storage.addGems(gemsEarned);
    this.storage.addSeasonXp(cleared ? 180 + diffBonus * 3 : 60);

    const trackId = this.activeStage?.track.id ?? 'st01_funky_overdrive';
    if (this.activeStage) {
      if (cleared && this.activeStage.track.stageNo > 0) {
        this.storage.markStageCleared(this.activeStage.track.stageNo);
      }
      this.storage.recordTrackResult(trackId, this.score, []);
      const prof = this.auth.getProfile();
      void this.serverRank.submitScore(trackId, prof.userId, prof.nickname, this.score);
    }

    const isFullCombo = cleared && this.goods === 0 && this.bads === 0 && this.misses === 0;
    const isAllPerfect = isFullCombo && this.greats === 0;

    this.fsm.transition('RESULT');
    this.bus.emit('run:complete', {
      trackId,
      cleared,
      score: this.score,
      maxCombo: this.maxCombo,
      perfects: this.perfects,
      greats: this.greats,
      goods: this.goods,
      bads: this.bads,
      misses: this.misses,
      isFullCombo,
      isAllPerfect,
      gemsEarned,
    });
  }

  private returnToLobby(): void {
    this.clock.stop();
    this.input.setEnabled(false);
    this.fsm.transition('LOBBY');
  }

  private getAvailableShields(): number {
    return this.runVipShield + this.storage.getSave().shields;
  }

  private tryConsumeShield(): boolean {
    if (this.runVipShield > 0) {
      this.runVipShield--;
      return true;
    }
    return this.storage.consumeShield();
  }

  private findClosestNoteInLane(lane: 0 | 1 | 2, songTime: number, maxWindowSec = 0.155): SekaiNote | null {
    if (!this.activeStage) return null;
    let best: SekaiNote | null = null;
    let bestDiff = maxWindowSec;
    for (const n of this.activeStage.notes) {
      if (n.hit || n.missed || n.lane !== lane) continue;
      const diff = Math.abs(n.timeSec - songTime);
      if (diff <= bestDiff) {
        bestDiff = diff;
        best = n;
      }
      if (n.timeSec > songTime + maxWindowSec) break;
    }
    return best;
  }

  private handleLanePress(lane: 0 | 1 | 2): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec();
    const note = this.findClosestNoteInLane(lane, songTime, 0.155);
    if (!note) {
      const reason = explainRejectedPress(this.activeStage.notes, lane, songTime);
      if (reason) this.bus.emit('input:feedback', { reason });
      return;
    }

    const signedMs = (songTime - note.timeSec) * 1000;
    const deltaMs = Math.abs(signedMs);
    if (note.kind === 'FLICK' && deltaMs > 65) return;
    this.resolveNoteHit(note, signedMs);
  }

  private handleLaneFlick(lane: 0 | 1 | 2): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec();
    const note = this.findClosestNoteInLane(lane, songTime, 0.165);
    if (!note || note.kind !== 'FLICK') return;
    const signedMs = (songTime - note.timeSec) * 1000;
    this.resolveNoteHit(note, Math.sign(signedMs) * Math.min(Math.abs(signedMs), 40));
  }

  private handleLaneRelease(lane: 0 | 1 | 2): void {
    if (!this.fsm.isPlaying() || !this.activeStage) return;
    const songTime = this.clock.getSongTimeSec();
    for (const n of this.activeStage.notes) {
      if (n.kind === 'HOLD' && n.holding && !n.holdCompleted && n.lane === lane) {
        if (n.endTimeSec - songTime <= 0.15) {
          n.holding = false;
          n.holdCompleted = true;
          this.applyJudgment(n, 'PERFECT', 1.0, true, 5, 'EXACT');
        } else {
          n.holding = false;
          n.missed = true;
          this.applyJudgment(n, 'MISS', 0, false, -60, 'FAST', 'HOLD_RELEASE');
        }
      }
    }
  }

  private resolveNoteHit(note: SekaiNote, signedDeltaMs: number): void {
    const absDeltaMs = Math.abs(signedDeltaMs);
    const res = evaluateSekaiTiming(absDeltaMs);
    const bias: 'EXACT' | 'FAST' | 'LATE' =
      res.grade === 'PERFECT' ? 'EXACT' : signedDeltaMs < 0 ? 'FAST' : 'LATE';
    note.hit = true;
    if (note.kind === 'HOLD' && res.keepsCombo) {
      note.holding = true;
      note.lastTickSec = this.clock.getSongTimeSec();
    } else if (note.kind === 'HOLD') {
      note.missed = true;
    }
    this.applyJudgment(note, res.grade, res.scoreRatio, res.keepsCombo, res.hpDelta, bias);
  }

  private applyJudgment(
    note: SekaiNote,
    grade: SekaiJudgeGrade,
    scoreRatio: number,
    keepsCombo: boolean,
    hpDelta: number,
    timingBias: 'EXACT' | 'FAST' | 'LATE',
    reason?: MissReason
  ): void {
    if (grade === 'MISS' || grade === 'BAD') {
      if (this.tryConsumeShield()) {
        this.sfx.playFeverStart();
        this.renderer.triggerHit(note.lane, 'PERFECT', true, false, 0);
        this.bus.emit('shield:blocked', { remainShields: this.getAvailableShields() });
        return;
      }
      this.combo = 0;
      if (grade === 'BAD') this.bads++;
      else this.misses++;
      this.hp = Math.max(0, this.hp + hpDelta);
      this.fever.addGauge(-20);
      this.clock.triggerMissMuffle();
      this.sfx.playLanding('MISS', 0, false, note.lane + 1);
      this.renderer.triggerHit(note.lane, grade, false, false, 0);

      this.bus.emit('landing:judged', {
        grade,
        lane: note.lane,
        combo: 0,
        scoreDelta: 0,
        timingBias,
        reason,
        isCritical: note.kind === 'CRITICAL',
        isFlick: note.kind === 'FLICK',
        isHold: note.kind === 'HOLD',
      });

      if (this.hp <= 0) {
        this.clock.pause();
        this.input.setEnabled(false);
        this.fsm.transition('REVIVE_PROMPT');
        const dur = Math.max(1, this.activeStage?.track.durationSec || 60);
        const nowSec = this.clock.getSongTimeSec();
        this.bus.emit('run:miss', {
          canFreeRevive: !this.freeReviveUsed,
          canReviveMore: this.revivesUsed < GAME_CONFIG.MAX_REVIVES_PER_RUN,
          progressRatio: Math.min(1, nowSec / dur),
          songTimeSec: nowSec,
          failureCause: reason ?? (timingBias === 'FAST' ? 'FAST' : 'LATE'),
        });
      }
      return;
    }

    if (keepsCombo) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    } else {
      this.combo = 0;
    }

    if (grade === 'PERFECT') this.perfects++;
    else if (grade === 'GREAT') this.greats++;
    else this.goods++;

    this.hp = Math.min(MAX_HP, this.hp + hpDelta);
    const kindMult = note.kind === 'CRITICAL' ? 2.0 : note.kind === 'FLICK' ? 1.5 : 1.0;
    const comboBonus = 1 + Math.min(1.0, this.combo * 0.01);
    const scoreDelta = Math.round(300 * scoreRatio * kindMult * comboBonus * this.fever.getMultiplier());
    this.score += scoreDelta;

    this.fever.addGauge(grade === 'PERFECT' ? 10 : grade === 'GREAT' ? 6 : 2);
    this.clock.triggerHitPunch(grade === 'PERFECT');
    this.sfx.playLanding(grade === 'PERFECT' ? 'PERFECT' : 'GREAT', this.combo, note.kind === 'FLICK', note.lane + 1);
    this.renderer.triggerHit(note.lane, grade, note.kind === 'CRITICAL', note.kind === 'FLICK', scoreDelta);

    this.bus.emit('landing:judged', {
      grade,
      lane: note.lane,
      combo: this.combo,
      scoreDelta,
      timingBias,
      isCritical: note.kind === 'CRITICAL',
      isFlick: note.kind === 'FLICK',
      isHold: note.kind === 'HOLD',
    });
  }

  private startCalibrate(): void {
    this.stopCalibrate();
    this.clock.ensureContext();
    this.calOffsets = [];
    this.calLastBeatMs = performance.now();
    this.sfx.playCalibTick();
    this.calIntervalId = window.setInterval(() => {
      this.calLastBeatMs = performance.now();
      this.sfx.playCalibTick();
    }, 500);
  }

  private stopCalibrate(): void {
    if (this.calIntervalId) {
      window.clearInterval(this.calIntervalId);
      this.calIntervalId = 0;
    }
  }

  private handleCalibrateTap(): number | null {
    if (!this.calIntervalId) return null;
    const now = performance.now();
    let deltaMs = now - this.calLastBeatMs;
    if (deltaMs > 250) deltaMs -= 500;
    this.calOffsets.push(deltaMs / 1000);
    if (this.calOffsets.length >= 4) {
      const avg = this.calOffsets.reduce((a, b) => a + b, 0) / this.calOffsets.length;
      const clamped = Math.max(
        GAME_CONFIG.SYNC_OFFSET_MIN_SEC,
        Math.min(GAME_CONFIG.SYNC_OFFSET_MAX_SEC, avg)
      );
      this.clock.setSyncOffset(clamped);
      this.storage.setSyncOffset(clamped);
      this.stopCalibrate();
      return clamped;
    }
    return null;
  }

  private getThemeColorHex(): number {
    const eq = this.storage.getSave().equippedSkin;
    return BALL_SKINS.find((s) => s.id === eq)?.color ?? 0x38bdf8;
  }

  private computeLiveRank(noteCount: number): { rank: 'D' | 'C' | 'B' | 'A' | 'S' | 'S+'; progress: number } {
    const targetS = Math.max(20000, noteCount * 420);
    const ratio = this.score / targetS;
    const rank: 'D' | 'C' | 'B' | 'A' | 'S' | 'S+' =
      ratio >= 1.2 ? 'S+' : ratio >= 0.92 ? 'S' : ratio >= 0.68 ? 'A' : ratio >= 0.45 ? 'B' : ratio >= 0.22 ? 'C' : 'D';
    return { rank, progress: Math.min(1, ratio) };
  }

  private loop(nowMs: number): void {
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    if (this.fsm.isPlaying() && this.activeStage) {
      this.updateGameplay(dtSec, nowMs, this.activeStage);
    } else {
      this.renderer.renderFrame(dtSec, {
        songTimeSec: 0,
        notes: [],
        heldLanes: [false, false, false],
        noteSpeed: this.storage.getSave().noteSpeed,
        feverActive: false,
        combo: 0,
        isAP: false,
        isFC: false,
        themeColorHex: this.getThemeColorHex(),
        noteSkin: this.storage.getSave().equippedNoteSkin,
        hitEffect: this.storage.getSave().equippedHitEffect,
        beamShape: this.storage.getSave().equippedBeamShape,
        lifeRatio: 1,
        stageNo: 1,
        accentHex: 0x38bdf8,
        secondaryHex: 0xa855f7,
        equippedDecors: this.storage.getSave().equippedDecors,
        isLobby: true,
      });
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  private updateGameplay(dtSec: number, nowMs: number, stage: ActiveSekaiStage): void {
    this.fever.update(dtSec);
    const songTime = this.clock.tickFrame(nowMs);
    const duration = Math.max(1, stage.track.durationSec);

    if (songTime >= duration - 0.15) {
      if (this.activeMode === 'OVERDRIVE_ENDLESS') {
        this.endlessLap++;
        this.speedMult = Math.min(1.25, this.baseSpeedMult + this.endlessLap * 0.05);
        for (const n of stage.notes) {
          n.hit = false;
          n.missed = false;
          n.holding = false;
          n.holdCompleted = false;
        }
        this.clock.start(stage.buffer, 0, this.speedMult);
        this.sfx.playFeverStart();
        return;
      }
      this.finishRun(true);
      return;
    }

    const demoHeld: [boolean, boolean, boolean] = [false, false, false];
    for (const n of stage.notes) {
      if (n.missed || n.holdCompleted) continue;

      // AutoPlay demo mode hits every note & holds every ribbon cleanly
      if (this.autoPlayDemo) {
        if (!n.hit && songTime >= n.timeSec) {
          this.resolveNoteHit(n, 8);
        }
        if (n.holding) demoHeld[n.lane] = true;
      }

      // Active HOLD ribbon ticking & completion
      if (n.kind === 'HOLD' && n.holding) {
        const laneStillHeld = this.autoPlayDemo || this.input.isLaneHeld(n.lane);
        if (!laneStillHeld && n.endTimeSec - songTime > 0.15) {
          n.holding = false;
          n.missed = true;
          this.applyJudgment(n, 'MISS', 0, false, -60, 'FAST', 'HOLD_RELEASE');
          continue;
        }
        if (songTime >= n.endTimeSec) {
          n.holding = false;
          n.holdCompleted = true;
          this.applyJudgment(n, 'PERFECT', 1.0, true, 8, 'EXACT');
          continue;
        }
        if (songTime - n.lastTickSec >= 0.16) {
          n.lastTickSec = songTime;
          this.combo++;
          this.maxCombo = Math.max(this.maxCombo, this.combo);
          this.score += Math.round(90 * this.fever.getMultiplier());
          this.fever.addGauge(2.5);
        }
        continue;
      }

      // Passed judgment window (+155ms) without hit -> MISS!
      if (!n.hit && songTime - n.timeSec > 0.155) {
        n.missed = true;
        this.applyJudgment(n, 'MISS', 0, false, -80, 'LATE', 'UNPLAYED');
        if (!this.fsm.isPlaying()) return;
      }
    }

    const heldLanes: [boolean, boolean, boolean] = this.autoPlayDemo
      ? demoHeld
      : this.input.getHeldLanes();
    const liveRank = this.computeLiveRank(stage.notes.length);
    const isFC = this.goods === 0 && this.bads === 0 && this.misses === 0;
    const isAP = isFC && this.greats === 0;

    let ghostDelta: number | null = null;
    if (this.activeMode === 'GHOST_RACE') {
      const targetScore = Math.max(12000, this.storage.getSave().highScores[stage.track.id] || 0);
      const expectedGhostScore = Math.round(targetScore * Math.min(1, songTime / duration));
      ghostDelta = Math.round(this.score - expectedGhostScore);
    }

    this.bus.emit('hud:update', {
      score: this.score,
      rank: liveRank.rank,
      rankProgress: liveRank.progress,
      combo: this.combo,
      maxCombo: this.maxCombo,
      progress: songTime / duration,
      feverGauge: this.fever.getGauge(),
      feverActive: this.fever.isActive(),
      life: this.hp,
      maxLife: MAX_HP,
      shields: this.getAvailableShields(),
      speedMult: this.speedMult,
      audioSuspended: this.clock.isAudioSuspended(),
      ghostDelta,
    });

    this.renderer.renderFrame(dtSec, {
      songTimeSec: songTime,
      notes: stage.notes,
      heldLanes,
      noteSpeed: this.storage.getSave().noteSpeed,
      feverActive: this.fever.isActive(),
      combo: this.combo,
      isAP,
      isFC,
      themeColorHex: this.getThemeColorHex(),
      noteSkin: this.storage.getSave().equippedNoteSkin,
      hitEffect: this.storage.getSave().equippedHitEffect,
      beamShape: this.storage.getSave().equippedBeamShape,
      lifeRatio: Math.max(0, Math.min(1, this.hp / MAX_HP)),
      stageNo: stage.track.stageNo,
      accentHex: stage.track.accentHex,
      secondaryHex: stage.track.secondaryHex,
      equippedDecors: this.storage.getSave().equippedDecors,
      isLobby: false,
    });
  }
}

void BALL_SKINS;
new NeonBounceSekaiApp();
