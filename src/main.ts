import { BALL_SKINS, GAME_CONFIG, type GameModeId } from './config/gameConfig';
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
import { OfflineStorage } from './services/OfflineStorage';
import { SocialAuthAdapter } from './services/SocialAuthAdapter';
import { MobileHudOverlay } from './ui/MobileHudOverlay';

class NeonBounceApp {
  private readonly bus = new EventBus();
  private readonly fsm = new StateMachine(this.bus);
  private readonly storage = new OfflineStorage();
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
  private freeReviveUsed = false;
  private endlessLap = 0;
  private speedMult = 1.0;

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
      onClaimVoluntaryReward: () => {
        this.storage.addGems(50);
        this.sfx.playFeverStart();
      },
      onReviveFree: () => this.resumeFromCheckpoint(true),
      onReviveVoluntaryAd: () => this.resumeFromCheckpoint(false),
      onGiveUpToResult: () => this.finishRun(),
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

    window.addEventListener('resize', () => this.renderer.resize());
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
    this.freeReviveUsed = false;
    this.endlessLap = 0;
    this.speedMult = 1.0;

    for (const n of stage.nodes) n.judged = false;
    this.fever.reset();
    this.spawner.reset();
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

  private resumeFromCheckpoint(isFree: boolean): void {
    if (!this.activeStage) return;
    if (isFree) this.freeReviveUsed = true;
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

  private finishRun(): void {
    this.clock.stop();
    this.swipe.setEnabled(false);

    let wonGhost: boolean | null = null;
    if (this.activeMode === 'GHOST_RACE' && this.activeStage) {
      const rival = this.ghostRace.sampleRivalAt(this.activeStage.track.durationSec);
      if (rival) wonGhost = this.score >= rival.score;
    }

    const gemsEarned = Math.max(10, Math.floor(this.score / 280) + (wonGhost ? 25 : 0));
    this.storage.addGems(gemsEarned);
    if (this.activeStage) {
      this.storage.recordTrackResult(
        this.activeStage.track.id,
        this.score,
        this.ghostRace.getRecordedSamples()
      );
    }

    this.fsm.transition('RESULT');
    this.bus.emit('run:complete', {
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
        this.speedMult = Math.min(1.3, 1.0 + this.endlessLap * 0.15);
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
        landingNode.judged = true;
        const survived = this.evaluateNodeArrival(landingNode);
        if (!survived) return;
      }
      this.nodeCursor++;
    }

    const prevNode = nodes[this.nodeCursor];
    const nextNode = nodes[Math.min(nodes.length - 1, this.nodeCursor + 1)];
    const dualActive = prevNode.isMirrorSplit || nextNode.isMirrorSplit;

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
      this.fever.isActive(),
      nextNode.index,
      (songTime - prevNode.timeSec) / Math.max(0.001, nextNode.timeSec - prevNode.timeSec)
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

    this.bus.emit('hud:update', {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      progress: songTime / duration,
      feverGauge: this.fever.getGauge(),
      feverActive: this.fever.isActive(),
      speedMult: this.speedMult,
      ghostDelta,
    });

    this.renderer.renderFrame(dtSec, ball, ghostPos, this.fever.isActive(), false);
  }

  private evaluateNodeArrival(node: BeatNode): boolean {
    const rawBallX = this.swipe.getBallX();

    // Check Spike Glitch trap first (non-lethal combo/fever penalty)
    if (node.glitchX !== null && Math.abs(rawBallX - node.glitchX) < 0.72) {
      this.combo = 0;
      this.fever.addGauge(-20);
      this.sfx.playGlitch();
      this.renderer.spawnGlitchBurst(node.glitchX, node.zPos);
      this.bus.emit('glitch:hit', { x: node.glitchX, z: node.zPos });
    }

    const evalX = node.isMirrorSplit ? Math.max(0.65, Math.abs(rawBallX)) : rawBallX;
    const targetX = node.isMirrorSplit ? Math.abs(node.xPos) : node.xPos;
    const res = evaluateTileLanding(evalX, targetX, GAME_CONFIG.TILE_HALF_WIDTH);

    if (res.grade === 'MISS') {
      this.combo = 0;
      this.sfx.playLanding('MISS', 0, false);
      this.renderer.spawnLandingBurst(rawBallX, node.zPos, 'MISS', false);
      this.renderer.cameraController.triggerShake(0.5);
      this.clock.pause();
      this.swipe.setEnabled(false);
      this.fsm.transition('REVIVE_PROMPT');
      this.bus.emit('run:miss', {
        canFreeRevive: !this.freeReviveUsed,
        songTimeSec: node.timeSec,
      });
      return false;
    }

    // Apply Spark Save gentle X nudge
    if (res.grade === 'SPARK_SAVE' && !node.isMirrorSplit) {
      this.swipe.setBallX(res.correctedBallX);
    }

    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    if (res.grade === 'PERFECT') this.perfects++;
    else if (res.grade === 'GREAT') this.greats++;
    else this.saves++;

    const bonusMult = (node.isSpring ? 1.5 : 1) * this.fever.getMultiplier() * this.speedMult;
    const scoreDelta = Math.round((100 + Math.min(150, this.combo * 5)) * res.scoreMultiplier * bonusMult);
    this.score += scoreDelta;

    this.fever.addGauge(res.feverDelta);
    this.spawner.triggerHitAnimation(node.index, res.grade);
    this.sfx.playLanding(res.grade, this.combo, node.isSpring);
    this.renderer.spawnLandingBurst(node.xPos, node.zPos, res.grade, node.isSpring);
    this.renderer.cameraController.triggerBeatPulse(res.grade === 'PERFECT' ? 1.1 : 0.65);

    this.bus.emit('landing:judged', {
      grade: res.grade,
      x: node.xPos,
      z: node.zPos,
      combo: this.combo,
      scoreDelta,
      isSpring: node.isSpring,
      isSplit: node.isMirrorSplit,
      isRail: node.isRail,
    });
    return true;
  }
}

new NeonBounceApp();
