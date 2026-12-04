import {
  BALL_SKINS,
  GAME_CONFIG,
  IAP_PRODUCTS,
  SHOP_ITEMS,
  type GameModeId,
} from './config/gameConfig';
import { AudioMasterClock } from './core/AudioMasterClock';
import { EventBus } from './core/EventBus';
import { StateMachine } from './core/StateMachine';
import { FftBeatGenerator } from './audio/FftBeatGenerator';
import { SfxSynthesizer } from './audio/SfxSynthesizer';
import { computeDeterministicBounce, type BeatNode } from './gameplay/BouncePhysics';
import { FeverDirector } from './gameplay/FeverDirector';
import { evaluateTileLanding } from './gameplay/LandingJudge';
import { TileSpawner } from './gameplay/TileSpawner';
import { SwipeController } from './input/SwipeController';
import { GhostRaceMode } from './modes/GhostRaceMode';
import { StageTourMode, type LoadedStage } from './modes/StageTourMode';
import { NeonLaneRenderer } from './render/NeonLaneRenderer';
import { BillingAdapter } from './services/BillingAdapter';
import { OfflineStorage } from './services/OfflineStorage';
import { SocialAuthAdapter } from './services/SocialAuthAdapter';
import { MobileHudOverlay } from './ui/MobileHudOverlay';

class NeonBounceApp {
  private readonly bus = new EventBus();
  private readonly fsm = new StateMachine(this.bus);
  private readonly storage = new OfflineStorage();
  private readonly billing = new BillingAdapter();
  private readonly auth = new SocialAuthAdapter();
  private readonly clock: AudioMasterClock;
  private readonly sfx: SfxSynthesizer;
  private readonly generator = new FftBeatGenerator();
  private readonly stageTour = new StageTourMode(this.generator);
  private readonly ghostRace = new GhostRaceMode();
  private readonly fever = new FeverDirector(this.bus);

  private readonly renderer: NeonLaneRenderer;
  private readonly spawner: TileSpawner;
  private readonly swipe: SwipeController;
  private readonly hud: MobileHudOverlay;

  private activeStage: LoadedStage | null = null;
  private activeMode: GameModeId = 'STAGE_TOUR';
  private nodeCursor = 0;

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfects = 0;
  private greats = 0;
  private saves = 0;
  private life: number = GAME_CONFIG.MAX_LIFE;
  private runVipShield = 0;
  private freeReviveUsed = false;
  private revivesUsed = 0;
  private endlessLap = 0;
  private baseSpeedMult = 1.0;
  private speedMult = 1.0;
  private holdCharge = 0;
  private holdTickAccum = 0;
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

    const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
    const hudRoot = document.getElementById('hud-root') as HTMLElement;
    const stageEl = (document.getElementById('stage-frame') || document.body) as HTMLElement;

    this.renderer = new NeonLaneRenderer(canvas);
    this.spawner = new TileSpawner(this.renderer.scene, 44);
    this.swipe = new SwipeController(stageEl);
    this.swipe.setSensitivity(save.swipeSensitivity);

    const skin = BALL_SKINS.find((s) => s.id === save.equippedSkin) || BALL_SKINS[0];
    this.renderer.applySkin(skin);

    this.hud = new MobileHudOverlay(hudRoot, this.bus, this.storage, this.auth, {
      onStartPlay: (trackId, mode) => this.startBuiltinRun(trackId, mode),
      onCustomAudioSelected: (file, mode) => this.startCustomAudioRun(file, mode),
      onEquipOrBuySkin: (skinId, price) => this.handleEquipSkin(skinId, price),
      onSyncOffsetChanged: (sec) => {
        this.clock.setSyncOffset(sec);
        this.storage.setSyncOffset(sec);
      },
      onSensitivityChanged: (val) => {
        this.swipe.setSensitivity(val);
        this.storage.setSwipeSensitivity(val);
      },
      onStartCalibrateTick: () => this.startCalibrate(),
      onStopCalibrate: () => this.stopCalibrate(),
      onCalibrateTap: () => this.handleCalibrateTap(),
      onClaimVoluntaryReward: () => this.handleClaimFreeGems(),
      onBuyIapProduct: (sku) => this.handleBuyIap(sku),
      onBuyShopItem: (itemId) => this.handleBuyShopItem(itemId),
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
    (window as unknown as Record<string, unknown>).__nbReadState = () => {
      if (!this.activeStage || !this.fsm.isPlaying()) return null;
      const nodes = this.activeStage.nodes;
      const next = nodes[Math.min(nodes.length - 1, this.nodeCursor + 1)];
      return {
        ballX: this.swipe.getBallX(),
        targetX: next.xPos,
        isMirrorSplit: next.isMirrorSplit,
        life: this.life,
        score: this.score,
        combo: this.combo,
      };
    };
    requestAnimationFrame((t) => this.loop(t));
  }

  private async startBuiltinRun(trackId: string, mode: GameModeId): Promise<void> {
    const ctx = this.clock.ensureContext();
    const stage = await this.stageTour.loadBuiltinStage(ctx, trackId);
    this.beginStage(stage, mode);
  }

  private async startCustomAudioRun(file: File, mode: GameModeId): Promise<void> {
    try {
      const ctx = this.clock.ensureContext();
      const stage = await this.stageTour.loadCustomAudioFile(ctx, file, 'NORMAL');
      this.beginStage(stage, mode);
    } catch {
      alert('오디오 파일을 디코딩할 수 없습니다. MP3/WAV/OGG 파일을 선택해 주세요.');
    }
  }

  private beginStage(stage: LoadedStage, mode: GameModeId): void {
    this.stopCalibrate();
    this.activeStage = stage;
    this.activeMode = mode;
    this.nodeCursor = 0;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfects = 0;
    this.greats = 0;
    this.saves = 0;
    this.life = GAME_CONFIG.MAX_LIFE;
    this.runVipShield = this.storage.getSave().adFreePass ? 1 : 0;
    this.freeReviveUsed = false;
    this.revivesUsed = 0;
    this.endlessLap = 0;
    this.holdCharge = 0;
    this.holdTickAccum = 0;
    this.baseSpeedMult = stage.track.speedMult || GAME_CONFIG.DIFFICULTY_SPEED_MULT[stage.track.difficulty];
    this.speedMult = this.baseSpeedMult;

    for (const n of stage.nodes) n.judged = false;
    this.fever.reset();
    this.spawner.reset();
    this.renderer.setLifeRatio(1, true);
    this.renderer.setTrackTheme(stage.track.accentHex, stage.track.secondaryHex, stage.track.bgHex);

    if (mode === 'GHOST_RACE') {
      const saved = this.storage.getBestGhost(stage.track.id);
      this.ghostRace.prepareRival(stage.nodes, saved);
    }

    this.swipe.setBallX(0);
    this.swipe.setEnabled(true);
    this.renderer.resetTrail(0, GAME_CONFIG.BALL_RADIUS, 0);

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
      const vipSkin = BALL_SKINS.find((s) => s.id === 'vip_solaris');
      if (vipSkin) this.renderer.applySkin(vipSkin);
    } else if (prod.kind === 'REMOVE_ADS') {
      this.storage.activateRemoveAds(prod.gems);
    } else {
      this.storage.addGems(prod.gems);
      if (prod.bonusShields) this.storage.addShields(prod.bonusShields);
    }
    this.sfx.playFeverStart();
    return res.message;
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
    if (res.ok) {
      this.resumeFromCheckpoint('AD');
    }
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
    this.life = GAME_CONFIG.MAX_LIFE;
    this.renderer.setLifeRatio(1, true);
    const safeIdx = Math.max(0, this.nodeCursor - 1);
    const safeNode = this.activeStage.nodes[safeIdx];
    this.nodeCursor = safeIdx;
    for (let i = safeIdx; i < this.activeStage.nodes.length; i++) {
      this.activeStage.nodes[i].judged = false;
    }
    this.swipe.setBallX(safeNode.xPos);
    this.swipe.setEnabled(true);
    this.renderer.resetTrail(safeNode.xPos, GAME_CONFIG.BALL_RADIUS, safeNode.zPos);
    this.clock.start(this.activeStage.buffer, Math.max(0, safeNode.timeSec), this.speedMult);
    this.fsm.transition('PLAYING');
  }

  private finishRun(cleared = true): void {
    this.clock.stop();
    this.swipe.setEnabled(false);

    let wonGhost: boolean | null = null;
    if (this.activeMode === 'GHOST_RACE' && this.activeStage) {
      const rival = this.ghostRace.sampleRivalAt(this.activeStage.track.durationSec);
      if (rival) wonGhost = this.score >= rival.score;
    }

    // Balanced play-to-earn gem economy (15 ~ 65 gems per clear; VIP 2x) matching Google Play IAP value
    const diffBonus =
      this.activeStage?.track.difficulty === 'INSANE'
        ? 25
        : this.activeStage?.track.difficulty === 'HARD'
          ? 18
          : this.activeStage?.track.difficulty === 'NORMAL'
            ? 12
            : 8;
    const scoreGems = Math.min(25, Math.floor(this.score / 12000));
    const baseGems = (cleared ? 15 + diffBonus : 5) + scoreGems + (wonGhost ? 15 : 0);
    const gemsEarned = this.storage.getSave().adFreePass ? baseGems * 2 : baseGems;
    this.storage.addGems(gemsEarned);
    const trackId = this.activeStage?.track.id ?? 'neon_pulse';
    if (this.activeStage) {
      this.storage.recordTrackResult(
        trackId,
        this.score,
        this.ghostRace.getRecordedSamples()
      );
    }

    this.fsm.transition('RESULT');
    this.bus.emit('run:complete', {
      trackId,
      cleared,
      score: this.score,
      maxCombo: this.maxCombo,
      perfects: this.perfects,
      greats: this.greats,
      saves: this.saves,
      gemsEarned,
      wonGhost,
    });
  }

  private returnToLobby(): void {
    this.clock.stop();
    this.swipe.setEnabled(false);
    this.spawner.reset();
    this.fsm.transition('LOBBY');
  }

  private handleEquipSkin(skinId: string, price: number): void {
    if (this.storage.unlockOrEquipSkin(skinId, price)) {
      const sk = BALL_SKINS.find((s) => s.id === skinId);
      if (sk) this.renderer.applySkin(sk);
    }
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

  private loop(nowMs: number): void {
    const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    if (this.fsm.isPlaying() && this.activeStage) {
      this.updateGameplay(dtSec, this.activeStage);
    } else {
      // Animated idle neon scene in Lobby / Modals
      const t = nowMs * 0.001;
      const idleBall = {
        x: Math.sin(t * 1.4) * 1.2,
        y: Math.abs(Math.sin(t * 3.1)) * 1.35,
        z: 0,
        normalizedProgress: 0,
        dualSplitOffset: 0,
      };
      this.renderer.renderFrame(dtSec, idleBall, null, false, true);
    }

    requestAnimationFrame((t) => this.loop(t));
  }

  private updateGameplay(dtSec: number, stage: LoadedStage): void {
    this.swipe.updateKeyboard(dtSec);
    this.fever.update(dtSec);

    const songTime = this.clock.getSongTimeSec();
    const duration = Math.max(1, stage.track.durationSec);

    // Track end handling: Stage/Ghost finishes, Endless ramps speed (1.0x -> 1.15x -> 1.30x)
    if (songTime >= duration - 0.15) {
      if (this.activeMode === 'OVERDRIVE_ENDLESS') {
        this.endlessLap++;
        this.speedMult = Math.min(1.55, this.baseSpeedMult + this.endlessLap * 0.12);
        this.nodeCursor = 0;
        for (const n of stage.nodes) n.judged = false;
        this.spawner.reset();
        this.clock.start(stage.buffer, 0, this.speedMult);
        this.sfx.playFeverStart();
        return;
      }
      this.finishRun();
      return;
    }

    const nodes = stage.nodes;
    while (this.nodeCursor < nodes.length - 2 && songTime >= nodes[this.nodeCursor + 1].timeSec) {
      const landingNode = nodes[this.nodeCursor + 1];
      if (!landingNode.judged) {
        if (this.autoPlayDemo) {
          const exactX = landingNode.isMirrorSplit
            ? Math.max(0.65, Math.abs(landingNode.xPos))
            : landingNode.xPos;
          this.swipe.setBallX(exactX);
        }
        landingNode.judged = true;
        const survived = this.evaluateNodeArrival(landingNode);
        if (!survived) return;
      }
      this.nodeCursor++;
    }

    const prevNode = nodes[this.nodeCursor];
    const nextNode = nodes[Math.min(nodes.length - 1, this.nodeCursor + 1)];
    const dualActive = prevNode.isMirrorSplit || nextNode.isMirrorSplit;

    if (this.autoPlayDemo) {
      const desiredX = nextNode.isMirrorSplit ? Math.max(0.65, Math.abs(nextNode.xPos)) : nextNode.xPos;
      const curX = this.swipe.getBallX();
      const nextX = curX + (desiredX - curX) * Math.min(1, dtSec * 16);
      this.swipe.setBallX(nextX);
    }

    const ball = computeDeterministicBounce(
      songTime,
      prevNode,
      nextNode,
      this.swipe.getBallX(),
      dualActive
    );

    this.spawner.syncVisibleWindow(
      nodes,
      ball.z,
      stage.track.accentHex,
      stage.track.secondaryHex,
      this.fever.isActive()
    );

    // Ghost Race recording & rival sampling
    let ghostPos: { x: number; y: number; z: number } | null = null;
    let ghostDelta: number | null = null;
    if (this.activeMode === 'GHOST_RACE') {
      this.ghostRace.recordPlayerSample(songTime, ball.x, this.score);
      const rival = this.ghostRace.sampleRivalAt(songTime);
      if (rival) {
        ghostPos = { x: rival.x, y: ball.y * 0.92, z: ball.z - 0.4 };
        ghostDelta = this.score - rival.score;
      }
    }

    // Active Long-Hold Slider & Beat-Tap Jump prompt logic!
    const isHoldingNow = this.autoPlayDemo || this.swipe.isHolding();
    let actionPrompt: 'NONE' | 'HOLD_SLIDE' | 'HOLD_WARNING' | 'BEAT_JUMP' = 'NONE';
    if (ball.isRailGlide) {
      this.clock.setHoldSustain(isHoldingNow);
      if (isHoldingNow) {
        actionPrompt = 'HOLD_SLIDE';
        this.holdCharge = Math.min(1, this.holdCharge + dtSec * 1.15);
        this.holdTickAccum += dtSec;
        if (this.holdTickAccum >= 0.12) {
          this.holdTickAccum = 0;
          this.score += Math.round(24 * this.fever.getMultiplier() * this.speedMult);
          this.fever.addGauge(1.8);
        }
      } else {
        actionPrompt = 'HOLD_WARNING';
        this.holdCharge = Math.max(0, this.holdCharge - dtSec * 1.8);
      }
    } else {
      this.holdCharge = Math.max(0, this.holdCharge - dtSec * 3.0);
      this.holdTickAccum = 0;
      const timeToNext = nextNode.timeSec - songTime;
      if (nextNode.isSpring && timeToNext > 0 && timeToNext <= 0.45) {
        actionPrompt = 'BEAT_JUMP';
      }
    }

    this.bus.emit('hud:update', {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      progress: songTime / duration,
      feverGauge: this.fever.getGauge(),
      feverActive: this.fever.isActive(),
      life: this.life,
      maxLife: GAME_CONFIG.MAX_LIFE,
      shields: this.getAvailableShields(),
      speedMult: this.speedMult,
      ghostDelta,
      actionPrompt,
      holdCharge: this.holdCharge,
    });

    this.renderer.renderFrame(dtSec, ball, ghostPos, this.fever.isActive(), false);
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

  private evaluateNodeArrival(node: BeatNode): boolean {
    const rawBallX = this.swipe.getBallX();
    let hitGlitch = false;

    // Check Spike Glitch dodge hazard (shield blocks it, else -12% life + combo reset!)
    if (node.glitchX !== null && Math.abs(rawBallX - node.glitchX) < 0.72) {
      hitGlitch = true;
      if (this.tryConsumeShield()) {
        this.sfx.playFeverStart();
        this.renderer.spawnLandingBurst(node.glitchX, node.zPos, 'SPARK_SAVE', false);
        this.bus.emit('shield:blocked', { remainShields: this.getAvailableShields() });
      } else {
        this.combo = 0;
        this.life = Math.max(0, this.life - GAME_CONFIG.GLITCH_LIFE_DAMAGE);
        this.fever.addGauge(-20);
        this.renderer.setLifeRatio(this.life / GAME_CONFIG.MAX_LIFE);
        this.renderer.triggerLifeDamageFlash();
        this.clock.triggerMissMuffle();
        this.sfx.playGlitch();
        this.renderer.spawnGlitchBurst(node.glitchX, node.zPos);
        this.bus.emit('glitch:hit', { x: node.glitchX, z: node.zPos });
        if (this.life <= 0) {
          this.clock.pause();
          this.swipe.setEnabled(false);
          this.fsm.transition('REVIVE_PROMPT');
          this.bus.emit('run:miss', {
            canFreeRevive: !this.freeReviveUsed,
            canReviveMore: this.revivesUsed < GAME_CONFIG.MAX_REVIVES_PER_RUN,
            songTimeSec: node.timeSec,
          });
          return false;
        }
      }
    }

    const evalX = node.isMirrorSplit ? Math.max(0.65, Math.abs(rawBallX)) : rawBallX;
    const targetX = node.isMirrorSplit ? Math.abs(node.xPos) : node.xPos;
    const res = evaluateTileLanding(evalX, targetX, GAME_CONFIG.TILE_HALF_WIDTH);

    if (res.grade === 'MISS') {
      if (this.tryConsumeShield()) {
        // Neon Shield absorbs the miss completely without dropping life or combo!
        if (!node.isMirrorSplit) this.swipe.setBallX(node.xPos);
        this.sfx.playFeverStart();
        this.renderer.spawnLandingBurst(node.xPos, node.zPos, 'SPARK_SAVE', false);
        this.spawner.triggerHitAnimation(node.index, 'SPARK_SAVE');
        this.bus.emit('shield:blocked', { remainShields: this.getAvailableShields() });
        return true;
      }

      this.combo = 0;
      this.life = Math.max(0, this.life - GAME_CONFIG.MISS_LIFE_DAMAGE);
      this.fever.addGauge(res.feverDelta);
      this.renderer.setLifeRatio(this.life / GAME_CONFIG.MAX_LIFE);
      this.renderer.triggerLifeDamageFlash();
      this.clock.triggerMissMuffle();
      this.sfx.playLanding('MISS', 0, false);
      this.renderer.spawnLandingBurst(rawBallX, node.zPos, 'MISS', false);
      this.renderer.cameraController.triggerShake(this.life <= 0 ? 0.65 : 0.42);
      this.spawner.triggerHitAnimation(node.index, 'MISS');

      this.bus.emit('landing:judged', {
        grade: 'MISS',
        x: node.xPos,
        z: node.zPos,
        combo: 0,
        scoreDelta: 0,
        isSpring: node.isSpring,
        isSplit: node.isMirrorSplit,
        isRail: node.isRail,
      });

      if (this.life <= 0) {
        this.clock.pause();
        this.swipe.setEnabled(false);
        this.fsm.transition('REVIVE_PROMPT');
        this.bus.emit('run:miss', {
          canFreeRevive: !this.freeReviveUsed,
          canReviveMore: this.revivesUsed < GAME_CONFIG.MAX_REVIVES_PER_RUN,
          songTimeSec: node.timeSec,
        });
        return false;
      }
      return true;
    }

    // Apply Spark Save gentle X nudge
    if (res.grade === 'SPARK_SAVE' && !node.isMirrorSplit) {
      this.swipe.setBallX(res.correctedBallX);
    }

    // Active press/hold check for SLIDE_RAIL (must hold!) & BOOST_SPRING (beat press bonus!)
    const isHoldingNow = this.autoPlayDemo || this.swipe.isHolding();
    const pressedOnBeat = this.autoPlayDemo || this.swipe.wasPressedWithin(340) || isHoldingNow;
    let finalGrade = res.grade;
    if (node.isRail && !isHoldingNow && finalGrade === 'PERFECT') {
      // Released early on a long-hold slider -> downgrade to GREAT (no hold bonus)
      finalGrade = 'GREAT';
    }

    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (finalGrade === 'PERFECT') {
      this.perfects++;
      if (this.life < GAME_CONFIG.MAX_LIFE) {
        this.life = Math.min(GAME_CONFIG.MAX_LIFE, this.life + GAME_CONFIG.PERFECT_LIFE_HEAL);
        this.renderer.setLifeRatio(this.life / GAME_CONFIG.MAX_LIFE);
      }
    } else if (finalGrade === 'GREAT') this.greats++;
    else this.saves++;

    const dodgedGlitch = node.glitchX !== null && !hitGlitch;
    const gimmickMult =
      node.isSpring
        ? pressedOnBeat
          ? 2.0
          : 1.2
        : node.isRail
          ? isHoldingNow
            ? 1.45
            : 0.9
          : 1;
    const bonusMult = gimmickMult * this.fever.getMultiplier() * this.speedMult;
    const dodgeBonus = dodgedGlitch ? GAME_CONFIG.DODGE_BONUS_SCORE : 0;
    const scoreDelta =
      Math.round((100 + Math.min(150, this.combo * 5)) * res.scoreMultiplier * bonusMult) + dodgeBonus;
    this.score += scoreDelta;

    const laneIdx = Math.max(0, Math.min(4, Math.round(((node.xPos + 2.3) / 4.6) * 4)));
    this.fever.addGauge(res.feverDelta);
    this.spawner.triggerHitAnimation(node.index, finalGrade);
    this.clock.triggerHitPunch(finalGrade === 'PERFECT');
    this.sfx.playLanding(finalGrade, this.combo, node.isSpring, laneIdx);
    this.renderer.spawnLandingBurst(node.xPos, node.zPos, finalGrade, node.isSpring);
    this.renderer.cameraController.triggerBeatPulse(finalGrade === 'PERFECT' ? 1.1 : 0.65);

    this.bus.emit('landing:judged', {
      grade: finalGrade,
      x: node.xPos,
      z: node.zPos,
      combo: this.combo,
      scoreDelta,
      isSpring: node.isSpring,
      isSplit: node.isMirrorSplit,
      isRail: node.isRail,
      dodgedGlitch,
    });
    return true;
  }
}

new NeonBounceApp();
