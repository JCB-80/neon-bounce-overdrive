import { failureHint, judgeFeedback, PRESS_LABELS, type FailureCause } from '../gameplay/InputFeedback';
import {
  fmtPrice,
  getFunRankLabel,
  locBeamShape,
  locDecor,
  locHitEffect,
  locHitSound,
  locIap,
  locNoteSkin,
  locShopItem,
  locTitle,
  pick,
} from '../i18n/i18n';
import {
  BALL_SKINS,
  BEAM_SHAPE_CATALOG,
  BUILTIN_TRACKS,
  GAME_CONFIG,
  HIT_EFFECT_CATALOG,
  HIT_SOUND_PACKS,
  IAP_PRODUCTS,
  NOTE_SKINS,
  PROFILE_TITLE_CATALOG,
  SEASON_PASS_TIERS,
  SHOP_ITEMS,
  STAGE_DECORS,
  WEEKLY_TOURNAMENT_TRACK_ID,
  type BeamShapeId,
  type GameModeId,
  type HitEffectId,
  type HitSoundPackId,
  type NoteSkinId,
  type ProfileTitleId,
  type StageDecorId,
  type TrackSpec,
} from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { GameStateId } from '../core/StateMachine';
import type { OfflineStorage } from '../services/OfflineStorage';
import type { ServerRankClient } from '../services/ServerRankClient';
import type { SocialAuthAdapter, SocialProvider } from '../services/SocialAuthAdapter';

export interface HudCallbacks {
  onStartPlay: (trackId: string, mode: GameModeId) => void;
  onCustomAudioSelected: (file: File, mode: GameModeId) => void;
  onEquipOrBuySkin: (skinId: string, price: number) => void;
  onSyncOffsetChanged: (sec: number) => void;
  onSensitivityChanged: (val: number) => void;
  onStartCalibrateTick: () => void;
  onStopCalibrate: () => void;
  onCalibrateTap: () => number | null;
  onClaimVoluntaryReward: () => Promise<void> | void;
  onBuyIapProduct: (sku: string) => Promise<string>;
  onBuyShopItem: (itemId: 'shield' | 'revive') => string;
  onBuyOrToggleDecor: (decorId: StageDecorId) => string;
  onBuyOrEquipNoteSkin: (skinId: NoteSkinId) => string;
  onBuyOrEquipHitSound: (soundId: HitSoundPackId) => string;
  onBuyOrEquipHitEffect: (effectId: HitEffectId) => string;
  onBuyOrEquipBeamShape: (beamId: BeamShapeId) => string;
  onBuyOrEquipTitle: (titleId: ProfileTitleId) => string;
  onClaimSeasonTier: (level: number, isPrem: boolean) => string;
  onBuyEmergencyOffer: () => Promise<void>;
  onReviveFree: () => void;
  onReviveTicket: () => void;
  onReviveGems: () => void;
  onReviveVoluntaryAd: () => Promise<void> | void;
  onGiveUpToResult: () => void;
  onReturnLobby: () => void;
  onPlayAgain: () => void;
}

export class MobileHudOverlay {
  private selectedMode: GameModeId = 'STAGE_TOUR';
  private selectedTrackId: string = BUILTIN_TRACKS[0].id;
  private activeModal: 'NONE' | 'SKIN' | 'SHOP' | 'PASS' | 'SETTINGS' | 'AUTH' | 'RANK' = 'NONE';
  private rankTab: 'TRACK' | 'TOTAL' = 'TRACK';
  private decorTab: 'DECORS' | 'NOTES' | 'EFFECTS' | 'SOUNDS' = 'DECORS';
  private shopNotice = '';
  private judgeTimer = 0;

  private lobbyEl!: HTMLDivElement;
  private loginEl!: HTMLDivElement;
  private ingameEl!: HTMLDivElement;
  private modalEl!: HTMLDivElement;
  private reviveEl!: HTMLDivElement;
  private resultEl!: HTMLDivElement;

  private scoreValEl!: HTMLElement;
  private rankBadgeEl!: HTMLElement;
  private rankFillEl!: HTMLElement;
  private comboValEl!: HTMLElement;
  private judgeEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private feverFillEl!: HTMLElement;
  private feverLabelEl!: HTMLElement;
  private lifeFillEl!: HTMLElement;
  private lifeLabelEl!: HTMLElement;
  private ghostPillEl!: HTMLElement;
  private speedPillEl!: HTMLElement;
  private shieldPillEl!: HTMLElement;
  private audioUnlockBtn!: HTMLButtonElement;
  private swipeHintEl!: HTMLElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly bus: EventBus,
    private readonly storage: OfflineStorage,
    private readonly auth: SocialAuthAdapter,
    private readonly serverRank: ServerRankClient,
    private readonly cb: HudCallbacks
  ) {
    this.injectStyles();
    this.buildDom();
    this.bindBus();
    this.renderLobby();
    if (!this.auth.hasCompletedLogin()) {
      this.renderLoginGate();
    } else {
      void this.syncServerRank();
    }
  }

  private async syncServerRank(): Promise<void> {
    const profile = this.auth.getProfile();
    const snap = await this.serverRank.fetchRank(this.selectedTrackId, profile.userId, profile.nickname);
    if (snap && !this.lobbyEl.classList.contains('nb-hidden')) {
      this.renderLobby(false);
    }
  }

  private injectStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      .nb-layer { position: absolute; inset: 0; pointer-events: none; display: flex; flex-direction: column; }
      .nb-hidden { display: none !important; }
      .nb-btn { pointer-events: auto; cursor: pointer; border: none; font-family: inherit; transition: transform .12s, filter .12s; white-space: nowrap; word-break: keep-all; overflow: hidden; text-overflow: ellipsis; min-width: 0; max-width: 100%; box-sizing: border-box; }
      .nb-btn:active { transform: scale(0.95); }
      .nb-glass { background: rgba(10, 14, 34, 0.78); backdrop-filter: blur(14px); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 16px; }
      @keyframes nb-shimmer {
        0% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }
      @keyframes nb-cta-sweep {
        0% { transform: translateX(-140%) skewX(-24deg); }
        48%, 100% { transform: translateX(260%) skewX(-24deg); }
      }
      @keyframes nb-disc-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      @keyframes nb-confetti-fall {
        0% { transform: translateY(-10vh) rotate(0deg) scale(0.9); opacity: 1; }
        85% { opacity: 0.95; }
        100% { transform: translateY(105vh) rotate(640deg) scale(1); opacity: 0; }
      }
      @keyframes nb-rank-stamp {
        0% { transform: scale(2.4) rotate(-18deg); opacity: 0; }
        55% { transform: scale(0.88) rotate(5deg); opacity: 1; }
        80% { transform: scale(1.06) rotate(-2deg); opacity: 1; }
        100% { transform: scale(1) rotate(0deg); opacity: 1; }
      }
      @keyframes nb-star-pop {
        0% { transform: scale(0) rotate(-35deg); opacity: 0; }
        65% { transform: scale(1.35) rotate(8deg); opacity: 1; }
        100% { transform: scale(1) rotate(0deg); opacity: 1; }
      }
      .nb-confetti-wrap { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
      .nb-confetti { position: absolute; top: -16px; width: 9px; height: 15px; border-radius: 3px; animation: nb-confetti-fall linear infinite; box-shadow: 0 0 8px currentColor; }
      .nb-res-card { position: relative; z-index: 1; text-align: center; overflow: hidden; background: linear-gradient(160deg, rgba(14,22,52,0.92), rgba(28,12,48,0.92)) !important; border: 1.5px solid rgba(244,114,182,0.58) !important; box-shadow: 0 0 40px rgba(56,189,248,0.28), 0 0 70px rgba(236,72,153,0.22), inset 0 1px 0 rgba(255,255,255,0.25); }
      .nb-res-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 4px; background: linear-gradient(90deg,#22d3ee,#f472b6,#fde047,#34d399,#22d3ee); background-size: 200% 100%; animation: nb-shimmer 3s linear infinite; }
      .nb-rank-emblem-wrap { position: relative; width: 92px; height: 92px; margin: 4px auto 2px; display: flex; align-items: center; justify-content: center; }
      .nb-rank-sunburst { position: absolute; inset: -14px; border-radius: 50%; background: conic-gradient(from 0deg, rgba(250,204,21,0.35), transparent 22deg, rgba(56,189,248,0.32) 45deg, transparent 67deg, rgba(244,114,182,0.35) 90deg, transparent 112deg, rgba(250,204,21,0.35) 135deg, transparent 157deg, rgba(56,189,248,0.32) 180deg, transparent 202deg, rgba(244,114,182,0.35) 225deg, transparent 247deg, rgba(250,204,21,0.35) 270deg, transparent 292deg, rgba(56,189,248,0.32) 315deg, transparent 337deg); animation: nb-disc-spin 9s linear infinite; filter: blur(1px); }
      .nb-rank-stamp { position: relative; z-index: 1; width: 78px; height: 78px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 38px; font-weight: 900; font-style: italic; color: #fff; border: 3px solid rgba(255,255,255,0.8); animation: nb-rank-stamp 520ms cubic-bezier(.18,.9,.3,1.15) forwards; text-shadow: 0 3px 12px rgba(0,0,0,0.6); }
      .nb-res-stars { display: flex; justify-content: center; gap: 8px; margin: 2px 0 4px; font-size: 24px; }
      .nb-res-star { display: inline-block; opacity: 0; animation: nb-star-pop 420ms cubic-bezier(.18,.95,.3,1.25) forwards; filter: drop-shadow(0 0 10px rgba(250,204,21,0.75)); }
      .nb-res-pills { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; margin: 2px 0; }
      .nb-res-pill { padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(15,23,42,0.78); border: 1px solid rgba(148,163,184,0.32); }
      .nb-lobby { justify-content: space-between; padding: max(18px, env(safe-area-inset-top)) 12px max(14px, env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(4,7,20,0.62) 0%, rgba(4,7,20,0.06) 32%, rgba(4,7,20,0.18) 58%, rgba(4,7,20,0.88) 100%), url('./art/pulse-stage-lobby-v1.png') center 52% / cover no-repeat; background-color: #040714; }
      .nb-topbar { display: flex; flex-direction: column; gap: 6px; padding: 7px 10px; border-radius: 16px; background: rgba(6,10,28,0.68); border: 1px solid rgba(56,189,248,0.34); box-shadow: 0 4px 20px rgba(0,0,0,0.38); backdrop-filter: blur(10px); }
      .nb-brand-wrap { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; min-width: 0; }
      .nb-brand { flex-shrink: 0; font-size: 19px; font-weight: 900; font-style: italic; letter-spacing: 1px; white-space: nowrap; background: linear-gradient(90deg,#22d3ee,#f472b6,#fde047,#22d3ee); background-size: 220% 100%; animation: nb-shimmer 4.5s linear infinite; -webkit-background-clip: text; color: transparent; filter: drop-shadow(0 0 10px rgba(56,189,248,0.55)); }
      .nb-sub { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: #bae6fd; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: rgba(56,189,248,0.16); border: 1px solid rgba(56,189,248,0.34); }
      .nb-pills { display: flex; width: 100%; justify-content: space-between; gap: 5px; align-items: center; }
      .nb-pill { pointer-events: auto; background: rgba(10,16,38,0.82); border: 1px solid rgba(148,163,184,0.34); color: #f8fafc; border-radius: 999px; padding: 4px 9px; font-size: 11px; font-weight: 800; white-space: nowrap; }
      .nb-tabs { display: inline-grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 3px; border-radius: 999px; background: rgba(6,10,28,0.72); border: 1px solid rgba(148,163,184,0.28); backdrop-filter: blur(10px); align-self: center; margin-top: 6px; }
      .nb-tab { padding: 5px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 800; color: #cbd5e1; background: transparent; border: none; }
      .nb-tab.active { color: #050816; background: linear-gradient(135deg,#22d3ee,#f472b6,#fde047); box-shadow: 0 0 14px rgba(244,114,182,0.55); }
      /* Open-Stage Center Hero Showcase */
      .nb-arena-showcase { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 10px; pointer-events: none; }
      .nb-stage-stepper { pointer-events: auto; display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; }
      .nb-step-arrow { width: 34px; height: 34px; border-radius: 50%; background: rgba(6,10,28,0.78); border: 1px solid rgba(56,189,248,0.45); color: #ffffff; font-size: 15px; font-weight: 900; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(8px); box-shadow: 0 0 14px rgba(56,189,248,0.28); }
      .nb-center-hero { flex: 1; max-width: 265px; padding: 11px 14px; border-radius: 20px; background: linear-gradient(145deg, rgba(8,14,38,0.78), rgba(32,12,52,0.74)); border: 1.5px solid rgba(244,114,182,0.58); box-shadow: 0 0 32px rgba(236,72,153,0.32), 0 0 18px rgba(34,211,238,0.24), inset 0 1px 0 rgba(255,255,255,0.24); backdrop-filter: blur(12px); text-align: center; }
      .nb-hero-disc { width: 42px; height: 42px; margin: 0 auto 6px; border-radius: 50%; background: conic-gradient(#22d3ee, #f472b6, #fbbf24, #22d3ee); display: flex; align-items: center; justify-content: center; box-shadow: 0 0 18px rgba(56,189,248,0.65); animation: nb-disc-spin 5.5s linear infinite; }
      .nb-hero-disc-inner { width: 16px; height: 16px; border-radius: 50%; background: #050816; border: 2.5px solid #ffffff; }
      /* Horizontal Swipeable Album Cover Carousel */
      .nb-carousel { pointer-events: auto; display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x mandatory; -webkit-overflow-scrolling: touch; padding: 4px 2px 8px; scrollbar-width: none; }
      .nb-carousel::-webkit-scrollbar { display: none; }
      .nb-album-card { scroll-snap-align: center; flex: 0 0 132px; padding: 9px 10px; border-radius: 15px; text-align: left; color: #f8fafc; position: relative; overflow: hidden; border: 1.2px solid rgba(148,163,184,0.28); backdrop-filter: blur(10px); transition: transform .16s, border-color .16s, box-shadow .16s; }
      .nb-album-card.tier-0 { background: linear-gradient(145deg, rgba(13,148,136,0.44), rgba(190,24,93,0.34)); }
      .nb-album-card.tier-1 { background: linear-gradient(145deg, rgba(2,132,199,0.44), rgba(109,40,217,0.38)); }
      .nb-album-card.tier-2 { background: linear-gradient(145deg, rgba(219,39,119,0.48), rgba(8,145,178,0.38)); }
      .nb-album-card.tier-3 { background: linear-gradient(145deg, rgba(217,119,6,0.52), rgba(190,18,60,0.46)); }
      .nb-album-card.selected { transform: translateY(-3px) scale(1.03); border-color: #fde047; box-shadow: 0 0 20px rgba(250,204,21,0.5), inset 0 1px 0 rgba(255,255,255,0.4); }
      .nb-stage-tag { display: inline-flex; align-items: center; white-space: nowrap; flex-shrink: 0; font-size: 9.5px; font-weight: 900; color: #ffffff; background: rgba(2,6,23,0.55); border: 1px solid rgba(255,255,255,0.28); padding: 1.5px 6px; border-radius: 6px; }
      .nb-badge { font-size: 9.5px; font-weight: 900; padding: 2px 7px; border-radius: 999px; flex-shrink: 0; white-space: nowrap; }
      .nb-badge.EASY { background: rgba(16,185,129,0.28); color: #6ee7b7; border: 1px solid rgba(52,211,153,0.55); }
      .nb-badge.NORMAL { background: rgba(56,189,248,0.28); color: #7dd3fc; border: 1px solid rgba(56,189,248,0.55); }
      .nb-badge.HARD { background: rgba(236,72,153,0.32); color: #f9a8d4; border: 1px solid rgba(244,114,182,0.6); }
      .nb-badge.INSANE { background: linear-gradient(135deg, rgba(244,63,94,0.55), rgba(250,204,21,0.45)); color: #fef08a; border: 1px solid rgba(250,204,21,0.75); }
      .nb-play-btn { position: relative; overflow: hidden; width: 100%; padding: 15px 12px; border-radius: 18px; background: linear-gradient(110deg,#06b6d4 0%,#ec4899 52%,#f59e0b 100%); color: #fff; font-size: 18px; font-weight: 900; letter-spacing: 1px; text-shadow: 0 2px 10px rgba(0,0,0,0.45); box-shadow: 0 0 28px rgba(236,72,153,0.58), 0 8px 24px rgba(6,182,212,0.42); border: 1.5px solid rgba(255,255,255,0.5); }
      .nb-play-btn::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 38%; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.52), rgba(255,255,255,0)); animation: nb-cta-sweep 2.6s ease-in-out infinite; pointer-events: none; }
      .nb-dock-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 7px; }
      .nb-dock-btn { padding: 9px 4px; border-radius: 14px; background: rgba(10,16,38,0.84); color: #f1f5f9; border: 1px solid rgba(148,163,184,0.3); font-size: 11px; font-weight: 800; backdrop-filter: blur(10px); display: flex; flex-direction: column; align-items: center; gap: 2px; }
      .nb-dock-btn.shop { background: linear-gradient(135deg, rgba(250,204,21,0.28), rgba(244,63,94,0.26)); border-color: rgba(250,204,21,0.65); color: #fef08a; }
      .nb-dock-btn.gem { background: rgba(16,185,129,0.2); border-color: rgba(52,211,153,0.55); color: #6ee7b7; }
      .nb-banner-ad { pointer-events: auto; margin-top: 7px; height: 48px; padding: 0 10px; border-radius: 12px; background: linear-gradient(90deg, rgba(15,23,42,0.92), rgba(30,41,59,0.88)); border: 1px solid rgba(148,163,184,0.28); display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .nb-banner-ad-tag { font-size: 9px; font-weight: 900; padding: 2px 5px; border-radius: 4px; background: rgba(250,204,21,0.22); color: #fde047; border: 1px solid rgba(250,204,21,0.45); flex-shrink: 0; }
      .nb-banner-remove { padding: 4px 8px; border-radius: 8px; background: rgba(244,63,94,0.22); border: 1px solid rgba(244,63,94,0.5); color: #fecdd3; font-size: 10px; font-weight: 900; flex-shrink: 0; }
      .nb-sec-btn { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; min-height: 44px; line-height: 1.2; text-align: center; padding: 12px 10px; border-radius: 14px; background: rgba(15,23,42,0.84); color: #f1f5f9; border: 1px solid rgba(148,163,184,0.34); font-size: 13px; font-weight: 800; backdrop-filter: blur(8px); }
      .nb-shop-btn { background: linear-gradient(135deg, rgba(250,204,21,0.28), rgba(244,63,94,0.26)); border-color: rgba(250,204,21,0.65); color: #fef08a; }
      .nb-shop-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 11px; border-radius: 12px; background: rgba(30,41,59,0.78); border: 1px solid rgba(148,163,184,0.22); text-align: left; }
      .nb-shop-row.vip { background: linear-gradient(135deg, rgba(250,204,21,0.2), rgba(244,63,94,0.18)); border-color: rgba(250,204,21,0.65); }
      .nb-buy-pill { padding: 7px 11px; border-radius: 10px; background: linear-gradient(135deg,#38bdf8,#818cf8); color: #0f172a; font-size: 11px; font-weight: 900; white-space: nowrap; flex-shrink: 0; }
      .nb-buy-pill.gold { background: linear-gradient(135deg,#facc15,#f97316); color: #0f172a; }
      .nb-shield-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(56,189,248,0.24); border: 1px solid rgba(56,189,248,0.6); color: #bae6fd; }
      .nb-reward-strip { margin-top: 8px; width: 100%; padding: 9px; border-radius: 12px; background: rgba(250,204,21,0.14); border: 1px solid rgba(250,204,21,0.45); color: #fde047; font-size: 11px; font-weight: 800; }
      /* In-game HUD */
      .nb-ingame { justify-content: space-between; padding: max(26px, env(safe-area-inset-top)) 14px max(20px, env(safe-area-inset-bottom)); }
      .nb-prog-bar { height: 5px; border-radius: 99px; background: rgba(255,255,255,0.14); overflow: hidden; margin-bottom: 10px; }
      .nb-prog-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); }
      .nb-hud-top { display: flex; justify-content: space-between; align-items: flex-start; }
      .nb-score { font-size: 28px; font-weight: 900; line-height: 1; text-shadow: 0 0 18px rgba(56,189,248,0.65); }
      .nb-rank-row { display: flex; align-items: center; gap: 6px; margin-top: 5px; }
      .nb-rank-chip { font-size: 11px; font-weight: 900; padding: 2px 7px; border-radius: 6px; background: linear-gradient(135deg,#38bdf8,#a855f7); color: #fff; min-width: 26px; text-align: center; }
      .nb-rank-bar { width: 96px; height: 6px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(148,163,184,0.3); overflow: hidden; }
      .nb-rank-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#fde047); }
      .nb-server-banner { pointer-events: auto; margin-top: 8px; padding: 7px 11px; border-radius: 12px; background: linear-gradient(135deg, rgba(14,116,144,0.38), rgba(88,28,135,0.38)); border: 1px solid rgba(56,189,248,0.45); display: flex; justify-content: space-between; align-items: center; font-size: 11px; font-weight: 800; color: #e0f2fe; cursor: pointer; }
      .nb-combo { font-size: 12px; font-weight: 900; color: #facc15; margin-top: 3px; }
      .nb-fever-wrap { width: 140px; }
      .nb-fever-label { font-size: 10px; font-weight: 900; color: #38bdf8; text-align: right; margin-bottom: 4px; }
      .nb-fever-bar { height: 8px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(56,189,248,0.45); overflow: hidden; }
      .nb-fever-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); }
      .nb-life-label { font-size: 10px; font-weight: 900; color: #34d399; text-align: right; margin: 5px 0 3px; }
      .nb-life-bar { height: 7px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(52,211,153,0.45); overflow: hidden; }
      .nb-life-fill { height: 100%; width: 100%; background: linear-gradient(90deg,#38bdf8,#34d399); transition: width .18s ease-out, background .2s; }
      @keyframes nb-judge-pop-a {
        0% { opacity: 0.4; transform: scale(1.42) translateY(8px) rotate(-1.5deg); filter: brightness(1.75) drop-shadow(0 0 18px currentColor); }
        38% { opacity: 1; transform: scale(0.95) translateY(-3px) rotate(0.8deg); filter: brightness(1.25) drop-shadow(0 0 14px currentColor); }
        68% { opacity: 1; transform: scale(1.05) translateY(0) rotate(0deg); filter: brightness(1.08) drop-shadow(0 0 10px currentColor); }
        100% { opacity: 1; transform: scale(1) translateY(0) rotate(0deg); filter: brightness(1) drop-shadow(0 0 8px currentColor); }
      }
      @keyframes nb-judge-pop-b {
        0% { opacity: 0.4; transform: scale(1.42) translateY(8px) rotate(1.5deg); filter: brightness(1.75) drop-shadow(0 0 18px currentColor); }
        38% { opacity: 1; transform: scale(0.95) translateY(-3px) rotate(-0.8deg); filter: brightness(1.25) drop-shadow(0 0 14px currentColor); }
        68% { opacity: 1; transform: scale(1.05) translateY(0) rotate(0deg); filter: brightness(1.08) drop-shadow(0 0 10px currentColor); }
        100% { opacity: 1; transform: scale(1) translateY(0) rotate(0deg); filter: brightness(1) drop-shadow(0 0 8px currentColor); }
      }
      @keyframes nb-judge-flare {
        0% { opacity: 0.95; transform: translate(-50%, -50%) scaleX(0.35) scaleY(1.4); }
        45% { opacity: 0.72; transform: translate(-50%, -50%) scaleX(1.35) scaleY(0.85); }
        100% { opacity: 0; transform: translate(-50%, -50%) scaleX(1.8) scaleY(0.3); }
      }
      .nb-judge { position: relative; align-self: center; width: max-content; max-width: 100%; margin-inline: auto; padding: 2px 14px; text-align: center; box-sizing: border-box; white-space: nowrap; word-break: keep-all; font-size: clamp(18px, 5.6vw, 30px); line-height: 1.12; font-weight: 900; font-style: italic; letter-spacing: 1.6px; opacity: 0; transform: scale(0.8); transition: opacity .16s ease-out; text-shadow: 0 0 12px #ffffff, 0 0 24px currentColor, 0 0 42px currentColor, 0 4px 12px rgba(0,0,0,0.95); -webkit-text-stroke: 0.6px rgba(255,255,255,0.65); pointer-events: none; will-change: transform, opacity, filter; }
      .nb-judge::before { content: ''; position: absolute; left: 50%; top: 50%; width: 135%; height: 14px; border-radius: 999px; background: radial-gradient(ellipse at center, rgba(255,255,255,0.92) 0%, currentColor 38%, rgba(0,0,0,0) 76%); opacity: 0; pointer-events: none; z-index: -1; }
      .nb-judge.show { opacity: 1; }
      .nb-judge.pop-a { animation: nb-judge-pop-a 260ms cubic-bezier(.18, .92, .28, 1.15) forwards; }
      .nb-judge.pop-b { animation: nb-judge-pop-b 260ms cubic-bezier(.18, .92, .28, 1.15) forwards; }
      .nb-judge.pop-a::before, .nb-judge.pop-b::before { animation: nb-judge-flare 280ms ease-out forwards; }
      .nb-judge.crit { font-size: clamp(20px, 6.2vw, 33px); letter-spacing: 2px; text-shadow: 0 0 14px #ffffff, 0 0 28px #fde047, 0 0 54px #f59e0b, 0 4px 14px rgba(0,0,0,0.96); }
      .nb-mode-pills { display: flex; justify-content: center; gap: 8px; margin-top: 6px; }
      .nb-ghost-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(168,85,247,0.28); border: 1px solid rgba(192,132,252,0.55); color: #f3e8ff; }
      .nb-speed-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(250,204,21,0.22); border: 1px solid rgba(250,204,21,0.6); color: #fef08a; }
      .nb-action-banner { align-self: center; min-width: 190px; padding: 7px 14px; border-radius: 14px; background: rgba(15,23,42,0.82); border: 1.5px solid #c084fc; text-align: center; font-size: 12px; font-weight: 900; color: #f5d0fe; box-shadow: 0 0 18px rgba(192,132,252,0.45); }
      .nb-action-banner.warn { border-color: #fb7185; color: #fda4af; box-shadow: 0 0 18px rgba(244,63,94,0.5); }
      .nb-action-banner.jump { border-color: #facc15; color: #fef08a; box-shadow: 0 0 18px rgba(250,204,21,0.55); }
      .nb-hold-bar { height: 6px; border-radius: 99px; background: rgba(255,255,255,0.16); overflow: hidden; margin-top: 5px; }
      .nb-hold-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#c084fc,#38bdf8,#facc15); transition: width .06s linear; }
      .nb-swipe-hint { align-self: center; max-width: calc(100% - 24px); padding: 7px 11px; border-radius: 12px; background: rgba(8,15,30,0.94); border: 1px solid #7dd3fc; font-size: clamp(11px, 3.3vw, 13px); font-weight: 800; line-height: 1.25; text-align: center; color: #f0f9ff; margin-bottom: max(12px, env(safe-area-inset-bottom)); pointer-events: none; overflow-wrap: anywhere; }
      .nb-swipe-hint strong { display: block; }
      .nb-swipe-hint small { display: block; margin-top: 3px; color: #bae6fd; font-size: 0.87em; }
      /* Modal Backdrop */
      .nb-modal-bg { pointer-events: auto; background: rgba(2,6,23,0.82); backdrop-filter: blur(8px); align-items: center; justify-content: center; padding: 18px; z-index: 20; }
      .nb-card { width: 100%; max-width: 380px; padding: 18px; color: #f8fafc; display: flex; flex-direction: column; gap: 12px; }
      .nb-card > * { flex-shrink: 0; }
      .nb-card h3 { font-size: 18px; font-weight: 900; }
      .nb-revive-prompt .nb-play-btn { font-size: clamp(12px, 3.6vw, 15px); }
      .nb-failure-reason { padding: 9px 10px; border-radius: 10px; background: rgba(244,63,94,0.12); color: #fecdd3; font-size: 12px; line-height: 1.45; word-break: keep-all; }
      #nb-buy-spass { font-size: clamp(9px, 2.65vw, 11px) !important; }
      #nb-revive-emergency { font-size: clamp(8px, 2.5vw, 10px) !important; }
      .nb-skin-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .nb-skin-item { padding: 12px 10px; border-radius: 14px; background: rgba(30,41,59,0.8); border: 1px solid rgba(148,163,184,0.25); color: #fff; text-align: center; }
      .nb-skin-item.equipped { border-color: #38bdf8; box-shadow: 0 0 14px rgba(56,189,248,0.45); }
      .nb-swatch { width: 34px; height: 34px; border-radius: 50%; margin: 0 auto 6px; box-shadow: 0 0 16px currentColor; }
      .nb-slider-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #cbd5e1; }
      .nb-slider-row input { width: 100%; accent-color: #38bdf8; }
      .nb-stat-grid { display: grid; grid-template-columns: repeat(3,1fr); gap: 8px; text-align: center; }
      .nb-stat-box { background: rgba(30,41,59,0.75); border-radius: 12px; padding: 10px 6px; }
      .nb-stat-num { font-size: 18px; font-weight: 900; }
      .nb-stat-lbl { font-size: 10px; color: #94a3b8; margin-top: 2px; }
    `;
    document.head.appendChild(style);
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    this.lobbyEl = document.createElement('div');
    this.lobbyEl.className = 'nb-layer nb-lobby';
    this.root.appendChild(this.lobbyEl);

    this.ingameEl = document.createElement('div');
    this.ingameEl.className = 'nb-layer nb-ingame nb-hidden';
    this.ingameEl.innerHTML = `
      <div>
        <div class="nb-prog-bar"><div class="nb-prog-fill" id="nb-prog-fill"></div></div>
        <div class="nb-hud-top">
          <div>
            <div class="nb-score" id="nb-score">0</div>
            <div class="nb-rank-row">
              <span class="nb-rank-chip" id="nb-rank-chip">D</span>
              <div class="nb-rank-bar"><div class="nb-rank-fill" id="nb-rank-fill"></div></div>
            </div>
            <div class="nb-combo" id="nb-combo">READY</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="nb-fever-wrap">
              <div class="nb-fever-label" id="nb-fever-label">FEVER 0%</div>
              <div class="nb-fever-bar"><div class="nb-fever-fill" id="nb-fever-fill"></div></div>
              <div class="nb-life-label" id="nb-life-label">♥ LIFE 100%</div>
              <div class="nb-life-bar"><div class="nb-life-fill" id="nb-life-fill"></div></div>
            </div>
            <button class="nb-btn nb-pill" id="nb-exit-btn">✕</button>
          </div>
        </div>
        <div class="nb-mode-pills">
          <div class="nb-ghost-pill nb-hidden" id="nb-ghost-pill"></div>
          <div class="nb-speed-pill nb-hidden" id="nb-speed-pill"></div>
          <div class="nb-shield-pill nb-hidden" id="nb-shield-pill"></div>
          <button class="nb-btn nb-speed-pill nb-hidden" id="nb-audio-unlock" style="background:rgba(244,63,94,0.85);border-color:#fda4af;color:#fff;">🔇 소리 켜기 (탭)</button>
        </div>
      </div>
      <div class="nb-judge" id="nb-judge" style="margin-bottom:26vh;">PERFECT</div>
      <div class="nb-swipe-hint" id="nb-swipe-hint"><strong>노트가 흰 선에 닿으면 같은 칸을 누르세요</strong><small>연결된 노트는 동시에 · 긴 노트는 계속 누르기 · 화살표는 밀기</small></div>
    `;
    this.root.appendChild(this.ingameEl);

    this.scoreValEl = this.ingameEl.querySelector('#nb-score')!;
    this.rankBadgeEl = this.ingameEl.querySelector('#nb-rank-chip')!;
    this.rankFillEl = this.ingameEl.querySelector('#nb-rank-fill')!;
    this.comboValEl = this.ingameEl.querySelector('#nb-combo')!;
    this.judgeEl = this.ingameEl.querySelector('#nb-judge')!;
    this.progressFillEl = this.ingameEl.querySelector('#nb-prog-fill')!;
    this.feverFillEl = this.ingameEl.querySelector('#nb-fever-fill')!;
    this.feverLabelEl = this.ingameEl.querySelector('#nb-fever-label')!;
    this.lifeFillEl = this.ingameEl.querySelector('#nb-life-fill')!;
    this.lifeLabelEl = this.ingameEl.querySelector('#nb-life-label')!;
    this.ghostPillEl = this.ingameEl.querySelector('#nb-ghost-pill')!;
    this.speedPillEl = this.ingameEl.querySelector('#nb-speed-pill')!;
    this.shieldPillEl = this.ingameEl.querySelector('#nb-shield-pill')!;
    this.audioUnlockBtn = this.ingameEl.querySelector('#nb-audio-unlock')!;
    this.swipeHintEl = this.ingameEl.querySelector('#nb-swipe-hint')!;
    this.ingameEl.querySelector('#nb-exit-btn')!.addEventListener('click', () => {
      this.cb.onReturnLobby();
    });

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.modalEl);

    this.loginEl = document.createElement('div');
    this.loginEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.loginEl.style.cssText = 'z-index:60;background:radial-gradient(circle at 50% 24%, rgba(30,41,92,0.92), rgba(4,7,20,0.97));backdrop-filter:blur(18px);';
    this.root.appendChild(this.loginEl);

    this.reviveEl = document.createElement('div');
    this.reviveEl.className = 'nb-layer nb-modal-bg nb-revive-prompt nb-hidden';
    this.root.appendChild(this.reviveEl);

    this.resultEl = document.createElement('div');
    this.resultEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.resultEl);
  }

  private bindBus(): void {
    this.bus.on('state:changed', ({ to }) => this.applyState(to));

    let lastHudDrawMs = 0;
    let lastScore = -1;
    let lastCombo = -1;
    let lastLifePct = -1;
    this.bus.on('hud:update', (u) => {
      const now = performance.now();
      const lifePct = Math.round(Math.min(100, Math.max(0, (u.life / Math.max(1, u.maxLife)) * 100)));
      const importantChange = u.score !== lastScore || u.combo !== lastCombo || lifePct !== lastLifePct;
      if (!importantChange && now - lastHudDrawMs < 55) return;
      lastHudDrawMs = now;

      if (u.score !== lastScore) {
        lastScore = u.score;
        this.scoreValEl.textContent = u.score.toLocaleString();
      }
      this.rankBadgeEl.textContent = u.rank;
      this.rankFillEl.style.width = `${Math.round(u.rankProgress * 100)}%`;
      this.rankBadgeEl.style.background =
        u.rank === 'S+' || u.rank === 'S'
          ? 'linear-gradient(135deg,#facc15,#f97316)'
          : u.rank === 'A'
            ? 'linear-gradient(135deg,#f472b6,#a855f7)'
            : 'linear-gradient(135deg,#38bdf8,#818cf8)';
      if (u.combo !== lastCombo) {
        lastCombo = u.combo;
        this.comboValEl.textContent = u.combo > 1 ? `${u.combo} COMBO` : 'READY';
      }
      this.progressFillEl.style.width = `${Math.min(100, Math.max(0, u.progress * 100)).toFixed(1)}%`;
      this.feverFillEl.style.width = `${Math.min(100, Math.max(0, u.feverGauge)).toFixed(0)}%`;
      this.feverLabelEl.textContent = u.feverActive ? '⚡ OVERDRIVE 2X!' : `FEVER ${Math.round(u.feverGauge)}%`;
      this.feverLabelEl.style.color = u.feverActive ? '#facc15' : '#38bdf8';

      if (lifePct !== lastLifePct) {
        lastLifePct = lifePct;
        this.lifeFillEl.style.width = `${lifePct}%`;
        this.lifeLabelEl.textContent = `♥ LIFE ${Math.round(u.life)}`;
        if (lifePct <= 25) {
          this.lifeLabelEl.style.color = '#fb7185';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#f43f5e,#fb7185)';
        } else if (lifePct <= 50) {
          this.lifeLabelEl.style.color = '#facc15';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#f59e0b,#facc15)';
        } else {
          this.lifeLabelEl.style.color = '#34d399';
          this.lifeFillEl.style.background = 'linear-gradient(90deg,#38bdf8,#34d399)';
        }
      }

      if (u.ghostDelta !== null) {
        this.ghostPillEl.classList.remove('nb-hidden');
        this.ghostPillEl.textContent =
          u.ghostDelta >= 0 ? `👻 +${u.ghostDelta} 앞서가는 중!` : `👻 ${u.ghostDelta} 추격 중!`;
      } else {
        this.ghostPillEl.classList.add('nb-hidden');
      }

      if (u.speedMult > 1.01) {
        this.speedPillEl.classList.remove('nb-hidden');
        this.speedPillEl.textContent = `⚡ ${u.speedMult.toFixed(2)}x SPEED`;
      } else {
        this.speedPillEl.classList.add('nb-hidden');
      }

      if (u.shields > 0) {
        this.shieldPillEl.classList.remove('nb-hidden');
        this.shieldPillEl.textContent = `🛡️ x${u.shields}`;
      } else {
        this.shieldPillEl.classList.add('nb-hidden');
      }

      this.audioUnlockBtn.classList.toggle('nb-hidden', !u.audioSuspended);

      const hintUntil = this.selectedTrackId === 'st01_funky_overdrive' ? 0.20 : 0.08;
      if (u.progress > hintUntil) {
        this.swipeHintEl.style.opacity = '0';
      } else {
        this.swipeHintEl.style.opacity = '1';
      }
    });

    this.bus.on('input:feedback', ({ reason }) => {
      const colors = { FAST: '#fbbf24', LATE: '#c4b5fd', WRONG_LANE: '#67e8f9' } as const;
      this.showJudgePopup(PRESS_LABELS[reason], colors[reason], 580);
    });

    this.bus.on('landing:judged', ({ grade, isCritical, isFlick, timingBias, reason }) => {
      const label =
        grade === 'PERFECT'
          ? isCritical
            ? '★ CRITICAL PERFECT'
            : isFlick
              ? '▲ FLICK PERFECT'
              : 'PERFECT'
          : judgeFeedback(grade, timingBias, reason);
      const color =
        grade === 'PERFECT'
          ? isCritical
            ? '#fde047'
            : '#38bdf8'
          : grade === 'GREAT'
            ? '#f472b6'
            : grade === 'GOOD'
              ? '#34d399'
              : grade === 'BAD'
                ? '#c084fc'
                : '#fb7185';
      this.showJudgePopup(label, color);
    });

    this.bus.on('shield:blocked', ({ remainShields }) => {
      this.shieldPillEl.classList.toggle('nb-hidden', remainShields <= 0);
      if (remainShields > 0) this.shieldPillEl.textContent = `🛡️ x${remainShields}`;
      this.showJudgePopup(`🛡️ 방어 · 잔여 ${remainShields}`, '#38bdf8');
    });

    this.bus.on('run:miss', ({ canFreeRevive, canReviveMore, progressRatio, failureCause }) => {
      this.renderRevivePrompt(canFreeRevive, canReviveMore, progressRatio, failureCause);
    });

    this.bus.on('run:complete', (res) => {
      this.renderResult(res);
    });
  }

  private judgeToggle = false;

  private showJudgePopup(text: string, color: string, lifetimeMs = 440): void {
    this.judgeEl.textContent = text;
    this.judgeEl.style.color = color;
    this.judgeToggle = !this.judgeToggle;
    const isCrit = text.includes('CRITICAL');
    this.judgeEl.classList.remove('pop-a', 'pop-b', 'crit');
    this.judgeEl.classList.add('show', this.judgeToggle ? 'pop-a' : 'pop-b');
    if (isCrit) this.judgeEl.classList.add('crit');
    window.clearTimeout(this.judgeTimer);
    this.judgeTimer = window.setTimeout(() => {
      this.judgeEl.classList.remove('show', 'pop-a', 'pop-b', 'crit');
    }, lifetimeMs);
  }

  private applyState(state: GameStateId): void {
    this.lobbyEl.classList.toggle('nb-hidden', state !== 'LOBBY');
    this.ingameEl.classList.toggle('nb-hidden', state !== 'PLAYING' && state !== 'FEVER');
    this.reviveEl.classList.toggle('nb-hidden', state !== 'REVIVE_PROMPT');
    this.resultEl.classList.toggle('nb-hidden', state !== 'RESULT');
    window.AndroidAds?.setBannerVisible?.(state === 'LOBBY' && !this.storage.getSave().adFreePass);
    if (state === 'PLAYING') {
      this.swipeHintEl.innerHTML = this.selectedTrackId === 'st01_funky_overdrive'
        ? pick(
            '<strong>노트가 흰 선에 닿으면 같은 칸을 눌러요</strong><small>왼쪽 → 가운데 → 오른쪽부터 한 칸씩 연습</small>',
            '<strong>Tap the matching lane on the line</strong><small>Start easy: Left → Center → Right single taps</small>',
            '<strong>白い線に重なったら同じレーンをタップ</strong><small>左 → 中央 → 右から1つずつ練習しよう</small>'
          )
        : pick(
            '<strong>노트가 흰 선에 닿으면 같은 칸을 누르세요</strong><small>연결된 노트는 동시에 · 긴 노트는 계속 누르기 · 화살표는 밀기</small>',
            '<strong>Tap matching lanes on the judgment line</strong><small>Linked = simultaneous · Long = hold · Arrow = flick</small>',
            '<strong>判定線に合わせてレーンをタップ</strong><small>連結は同時押し・ロングは長押し・矢印はフリック</small>'
          );
    }
    if (state === 'LOBBY') {
      this.renderLobby();
    }
  }

  private getFunRankTitle(rank: number): { label: string; color: string } {
    return getFunRankLabel(rank);
  }

  renderLobby(fetchServer = true): void {
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();
    const srv = this.serverRank.getCached();
    if (fetchServer) void this.syncServerRank();

    const modeTabs: Array<{ id: GameModeId; label: string; desc: string }> = [
      {
        id: 'STAGE_TOUR',
        label: pick('🎵 투어', '🎵 Tour', '🎵 ツアー'),
        desc: pick(
          '🎵 1곡 완주 모드 · 클리어하고 S+ 랭크 & 서버 순위 도전!',
          '🎵 Stage Tour · Clear songs for S+ Rank & Server Leaderboard!',
          '🎵 1曲完走モード・クリアしてS+ランク＆ランキング挑戦！'
        ),
      },
      {
        id: 'GHOST_RACE',
        label: pick('👻 고스트', '👻 Ghost', '👻 ゴースト'),
        desc: pick(
          '👻 1:1 기록 대결 · 내 최고 기록과 실시간 점수 차이 경쟁!',
          '👻 1v1 Ghost Race · Beat your personal best score in real time!',
          '👻 1対1記録対決・自己ベストとリアルタイムスコア勝負！'
        ),
      },
      {
        id: 'OVERDRIVE_ENDLESS',
        label: pick('⚡ 무한', '⚡ Endless', '⚡ 無限'),
        desc: pick(
          '⚡ 무한 가속 챌린지 · 끝없이 반복되며 1바퀴마다 속도 +5% 상승!',
          '⚡ Endless Overdrive · Non-stop loop with +5% speed every lap!',
          '⚡ 無限加速チャレンジ・1周ごとに速度+5%アップ！'
        ),
      },
    ];
    const activeModeSpec = modeTabs.find((m) => m.id === this.selectedMode) || modeTabs[0];

    const carouselHtml = BUILTIN_TRACKS.map((t: TrackSpec) => {
      const best = save.highScores[t.id] || 0;
      const unlocked = this.storage.isStageUnlocked(t.stageNo);
      const sel = t.id === this.selectedTrackId ? 'selected' : '';
      const stg = String(t.stageNo).padStart(2, '0');
      const prevStg = String(Math.max(1, t.stageNo - 1)).padStart(2, '0');
      const tierIdx = t.stageNo >= 16 ? 3 : t.stageNo >= 11 ? 2 : t.stageNo >= 6 ? 1 : 0;
      const tourneyBadge = t.id === WEEKLY_TOURNAMENT_TRACK_ID ? ' 🏆' : '';
      return `
        <button class="nb-btn nb-album-card tier-${tierIdx} ${sel}" data-track="${t.id}" style="${unlocked ? '' : 'opacity:0.52;filter:saturate(0.45);'}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
            <span class="nb-stage-tag">${unlocked ? '' : '🔒 '}ST.${stg}${tourneyBadge}</span>
            <span class="nb-badge ${t.difficulty}">${unlocked ? t.difficulty : 'LOCKED'}</span>
          </div>
          <div style="font-size:12px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${t.title}</div>
          <div style="font-size:9.5px;color:#e2e8f0;margin-top:3px;opacity:0.88;">${
            unlocked
              ? `${t.bpm} BPM · ${best > 0 ? best.toLocaleString() : 'NEW'}`
              : pick(`🔒 ST.${prevStg} 클리어 시 해금`, `🔒 Clear ST.${prevStg}`, `🔒 ST.${prevStg}クリアで解放`)
          }</div>
        </button>
      `;
    }).join('');

    const selIdx = Math.max(0, BUILTIN_TRACKS.findIndex((t) => t.id === this.selectedTrackId));
    const selTrack = BUILTIN_TRACKS[selIdx] || BUILTIN_TRACKS[0];
    const selUnlocked = this.storage.isStageUnlocked(selTrack.stageNo);
    const selPrevStg = String(Math.max(1, selTrack.stageNo - 1)).padStart(2, '0');
    const selBoard = this.buildTrackLeaderboard(selTrack.id);
    const useSrvTrack = srv && srv.trackId === selTrack.id && srv.trackTop10.length > 0;
    const displayMyRank = useSrvTrack ? srv.myTrackRank : selBoard.myRank;
    const totalBoard = this.buildTotalLeaderboard();
    const myServerTotalRank = srv ? srv.myTotalRank : totalBoard.myRank;
    const totalPlayersCount = srv ? srv.totalPlayers : 10;
    const myBestSel = Math.max(save.highScores[selTrack.id] || 0, useSrvTrack ? srv.myTrackScore : 0);

    const freeGemSt = this.storage.getFreeGemStatus();
    const freeGemLabel = freeGemSt.ok
      ? `🎁 +${GAME_CONFIG.FREE_GEM_REWARD_AMOUNT}💎`
      : pick('🎁 대기중', '🎁 Wait', '🎁 待機中');

    this.lobbyEl.innerHTML = `
      <div style="display:flex;flex-direction:column;">
        <div class="nb-topbar">
          <div class="nb-brand-wrap">
            <div class="nb-brand">PULSELANE ${save.adFreePass ? '<span style="font-size:11px;color:#facc15;">👑VIP</span>' : ''}</div>
            <div class="nb-sub">🛡️${save.shields} · ⚡${save.reviveTickets}</div>
          </div>
          <div class="nb-pills">
            <button class="nb-btn nb-pill" id="nb-pass-btn" style="border-color:rgba(250,204,21,0.65);color:#fde047;">🎟️ ${pick('패스', 'Pass', 'パス')}</button>
            <button class="nb-btn nb-pill" id="nb-auth-btn">👤 ${profile.nickname.slice(0, 6)}</button>
            <button class="nb-btn nb-pill" id="nb-gem-pill" style="border-color:rgba(34,211,238,0.55);color:#67e8f9;">💎 ${save.gems}</button>
            <button class="nb-btn nb-pill" id="nb-settings-btn">⚙️</button>
          </div>
        </div>
        <div class="nb-server-banner" id="nb-server-rank-banner" style="margin-top:7px;padding:10px 13px;border-radius:16px;background:linear-gradient(120deg, rgba(14,26,64,0.88), rgba(44,14,68,0.84));border:1.8px solid ${
          (PROFILE_TITLE_CATALOG.find((t) => t.id === save.equippedTitle) || PROFILE_TITLE_CATALOG[0]).borderCss
        };box-shadow:0 0 22px rgba(250,204,21,0.24), inset 0 1px 0 rgba(255,255,255,0.2);align-items:center;">
          <div style="display:flex;align-items:center;gap:9px;min-width:0;">
            <div style="width:36px;height:36px;border-radius:12px;background:linear-gradient(135deg,rgba(250,204,21,0.32),rgba(249,115,22,0.28));border:1px solid rgba(250,204,21,0.65);display:flex;align-items:center;justify-content:center;font-size:19px;flex-shrink:0;box-shadow:0 0 12px rgba(250,204,21,0.35);">🏆</div>
            <div style="min-width:0;">
              <div style="font-size:10px;font-weight:800;color:#94a3b8;letter-spacing:0.4px;">🌐 ${srv ? pick('서버 실시간 전체 랭킹', 'Live Global Ranking', 'リアルタイム総合順位') : pick('로컬 전체 랭킹', 'Local Ranking', 'ローカル総合順位')}</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:1px;">
                <strong style="font-size:19px;line-height:1.1;font-weight:900;font-style:italic;color:${this.getFunRankTitle(myServerTotalRank).color};text-shadow:0 0 12px rgba(250,204,21,0.45);">${this.getFunRankTitle(myServerTotalRank).label}</strong>
                <span style="font-size:11px;font-weight:800;color:#cbd5e1;">/ ${totalPlayersCount}${pick('명', '', '人')}</span>
                ${
                  save.equippedTitle !== 'none'
                    ? (() => {
                        const tSpec = PROFILE_TITLE_CATALOG.find((t) => t.id === save.equippedTitle);
                        return tSpec
                          ? `<span style="padding:2px 7px;border-radius:999px;font-size:9.5px;font-weight:900;background:${tSpec.badgeBg};color:${tSpec.badgeColor};border:1px solid ${tSpec.borderCss};">${locTitle(tSpec.id, tSpec.label, tSpec.desc).name}</span>`
                          : '';
                      })()
                    : ''
                }
              </div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div style="font-size:13px;font-weight:900;color:#67e8f9;">${pick(`곡 #${displayMyRank}위`, `Track #${displayMyRank}`, `曲 ${displayMyRank}位`)}</div>
            <div style="font-size:10px;font-weight:800;color:#fde047;margin-top:2px;">TOP 10 ▸</div>
          </div>
        </div>
        <div class="nb-tabs">
          ${modeTabs
            .map(
              (m) =>
                `<button class="nb-btn nb-tab ${this.selectedMode === m.id ? 'active' : ''}" data-mode="${m.id}">${m.label}</button>`
            )
            .join('')}
        </div>
        <div style="margin-top:5px;padding:5px 10px;border-radius:10px;background:rgba(6,10,28,0.74);border:1px solid rgba(56,189,248,0.32);font-size:10.5px;font-weight:800;color:#bae6fd;text-align:center;backdrop-filter:blur(8px);">${activeModeSpec.desc}</div>
      </div>

      <div class="nb-arena-showcase">
        <div class="nb-stage-stepper">
          <button class="nb-btn nb-step-arrow" id="nb-prev-stage">◀</button>
          <div class="nb-center-hero">
            <div class="nb-hero-disc"><div class="nb-hero-disc-inner"></div></div>
            <div style="display:flex;justify-content:center;align-items:center;gap:6px;margin-bottom:3px;">
              <span class="nb-stage-tag">${selUnlocked ? '' : '🔒 '}ST.${String(selTrack.stageNo).padStart(2, '0')} / 20</span>
              <span class="nb-badge ${selTrack.difficulty}">${selUnlocked ? selTrack.difficulty : 'LOCKED'}</span>
            </div>
            <div style="font-size:16px;font-weight:900;color:#ffffff;letter-spacing:0.4px;text-shadow:0 2px 10px rgba(0,0,0,0.65);">${selTrack.title}</div>
            <div style="font-size:10.5px;color:#e2e8f0;margin-top:3px;font-weight:700;">
              ${selTrack.bpm} BPM · ${selTrack.speedMult.toFixed(2)}x · 🏆 <strong style="color:#fde047;">${myBestSel.toLocaleString()}</strong>
            </div>
          </div>
          <button class="nb-btn nb-step-arrow" id="nb-next-stage">▶</button>
        </div>
      </div>

      <div>
        <div class="nb-carousel" id="nb-album-carousel">${carouselHtml}</div>
        <button class="nb-btn nb-play-btn" id="nb-play-btn" style="${selUnlocked ? '' : 'background:linear-gradient(135deg,#334155,#1e293b);color:#cbd5e1;box-shadow:none;'}">${
          selUnlocked
            ? `▶ PLAY · ST.${String(selTrack.stageNo).padStart(2, '0')} ${pick('시작!', 'START!', 'スタート！')}`
            : pick(`🔒 ST.${selPrevStg} 클리어 후 해금`, `🔒 Clear ST.${selPrevStg} to Unlock`, `🔒 ST.${selPrevStg}クリアで解放`)
        }</button>
        <div class="nb-dock-row">
          <button class="nb-btn nb-dock-btn" id="nb-skin-btn"><span style="font-size:15px;">🎛️</span><span>${pick('꾸미기', 'Style', 'カスタム')}</span></button>
          <button class="nb-btn nb-dock-btn shop" id="nb-shop-btn"><span style="font-size:15px;">🛒</span><span>${pick('상점', 'Shop', 'ショップ')}</span></button>
          <button class="nb-btn nb-dock-btn" id="nb-rank-btn"><span style="font-size:15px;">🏆</span><span>${pick('랭킹', 'Rank', '順位')}</span></button>
          <button class="nb-btn nb-dock-btn gem" id="nb-reward-btn" ${freeGemSt.ok ? '' : 'style="opacity:0.55;"'}><span style="font-size:15px;">🎁</span><span>${freeGemLabel.replace('🎁 ', '')}</span></button>
        </div>
        ${
          save.adFreePass || window.AndroidAds
            ? ''
            : `<div class="nb-banner-ad" id="nb-banner-ad">
                <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                  <span class="nb-banner-ad-tag">AD</span>
                  <div style="min-width:0;">
                    <div style="font-size:11px;font-weight:800;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${pick('스폰서 배너 광고 영역 (AdMob 320×50)', 'Sponsored Banner Ad (AdMob 320×50)', 'スポンサーバナー広告 (AdMob 320×50)')}</div>
                    <div style="font-size:9.5px;color:#94a3b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${pick('광고 제거 패스 구매 시 즉시 영구 삭제', 'Remove forever with Remove Ads Pass', '広告削除パス購入で永久非表示')}</div>
                  </div>
                </div>
                <button class="nb-btn nb-banner-remove" id="nb-banner-remove-btn">🚫 ${pick('제거', 'Remove', '削除')}</button>
              </div>`
        }
      </div>
    `;
    window.AndroidAds?.setBannerVisible?.(!save.adFreePass);

    // Smoothly center the currently selected album card in the horizontal carousel
    const selCard = this.lobbyEl.querySelector<HTMLElement>('.nb-album-card.selected');
    selCard?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });

    this.lobbyEl.querySelector('#nb-prev-stage')!.addEventListener('click', () => {
      const prev = BUILTIN_TRACKS[(selIdx - 1 + BUILTIN_TRACKS.length) % BUILTIN_TRACKS.length];
      this.selectedTrackId = prev.id;
      this.renderLobby(false);
    });
    this.lobbyEl.querySelector('#nb-next-stage')!.addEventListener('click', () => {
      const next = BUILTIN_TRACKS[(selIdx + 1) % BUILTIN_TRACKS.length];
      this.selectedTrackId = next.id;
      this.renderLobby(false);
    });

    this.lobbyEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset.mode as GameModeId;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTrackId = btn.dataset.track!;
        this.renderLobby();
      });
    });

    this.lobbyEl.querySelector('#nb-play-btn')!.addEventListener('click', () => {
      if (!selUnlocked) {
        const maxStage = this.storage.getMaxUnlockedStage();
        const unlockTrack = BUILTIN_TRACKS.find((t) => t.stageNo === maxStage) || BUILTIN_TRACKS[0];
        this.selectedTrackId = unlockTrack.id;
        this.renderLobby(false);
        return;
      }
      this.cb.onStartPlay(this.selectedTrackId, this.selectedMode);
    });
    this.lobbyEl.querySelector('#nb-pass-btn')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('PASS');
    });
    this.lobbyEl.querySelector('#nb-skin-btn')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('SKIN');
    });
    this.lobbyEl.querySelector('#nb-shop-btn')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('SHOP');
    });
    this.lobbyEl.querySelector('#nb-gem-pill')!.addEventListener('click', () => {
      this.shopNotice = '';
      this.openModal('SHOP');
    });
    this.lobbyEl.querySelector('#nb-settings-btn')!.addEventListener('click', () => {
      this.openModal('SETTINGS');
    });
    this.lobbyEl.querySelector('#nb-rank-btn')!.addEventListener('click', () => {
      this.openModal('RANK');
    });
    this.lobbyEl.querySelector('#nb-server-rank-banner')!.addEventListener('click', () => {
      this.rankTab = 'TOTAL';
      this.openModal('RANK');
    });
    this.lobbyEl.querySelector('#nb-auth-btn')!.addEventListener('click', () => {
      this.openModal('AUTH');
    });
    this.lobbyEl.querySelector('#nb-reward-btn')!.addEventListener('click', async () => {
      await this.cb.onClaimVoluntaryReward();
      this.renderLobby();
    });
    this.lobbyEl.querySelector('#nb-banner-remove-btn')?.addEventListener('click', () => {
      this.shopNotice = '🚫 광고 제거 패스(₩2,900) 또는 VIP 패스 구매 시 배너·리워드 광고가 영구 제거됩니다!';
      this.openModal('SHOP');
    });
  }

  private openModal(type: 'SKIN' | 'SHOP' | 'PASS' | 'SETTINGS' | 'AUTH' | 'RANK'): void {
    this.activeModal = type;
    this.modalEl.classList.remove('nb-hidden');
    if (type === 'SKIN') this.renderSkinModal();
    else if (type === 'SHOP') this.renderShopModal();
    else if (type === 'PASS') this.renderSeasonPassModal();
    else if (type === 'SETTINGS') this.renderSettingsModal();
    else if (type === 'RANK') this.renderRankModal();
    else this.renderAuthModal();
  }

  private renderSeasonPassModal(): void {
    const save = this.storage.getSave();
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card" style="max-height:84vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🎟️ ${pick('시즌 1 리듬 패스', 'Season 1 Rhythm Pass', 'シーズン1 リズムパス')}</h3>
          <span class="nb-pill" style="color:#fde047;">XP ${save.seasonXp}</span>
        </div>
        ${
          this.shopNotice
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);font-size:11px;font-weight:800;color:#bae6fd;">${this.shopNotice}</div>`
            : ''
        }
        ${
          save.seasonPassPremium
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(250,204,21,0.18);border:1px solid rgba(250,204,21,0.55);font-size:11px;font-weight:900;color:#fde047;">👑 ${pick('프리미엄 시즌 패스 활성화 중!', 'Premium Season Pass Active!', 'プレミアムパス有効中！')}</div>`
            : `<button class="nb-btn nb-play-btn" id="nb-buy-spass" style="padding:10px;font-size:13px;">👑 ${pick(`프리미엄 패스 해금 (${fmtPrice('₩5,900')})`, `Unlock Premium Pass (${fmtPrice('₩5,900')})`, `プレミアムパス解放 (${fmtPrice('₩5,900')})`)}</button>`
        }
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${SEASON_PASS_TIERS.map((t) => {
            const unlocked = save.seasonXp >= t.xpRequired;
            const freeClaimed = save.claimedFreeTiers.includes(t.level);
            const premClaimed = save.claimedPremTiers.includes(t.level);
            return `
              <div class="nb-shop-row" style="padding:8px 10px;">
                <div style="min-width:58px;">
                  <div style="font-size:12px;font-weight:900;color:#38bdf8;">Lv.${t.level}</div>
                  <div style="font-size:9px;color:#94a3b8;">${t.xpRequired} XP</div>
                </div>
                <button class="nb-btn nb-buy-pill" data-claim-free="${t.level}" ${!unlocked || freeClaimed ? 'disabled style="opacity:0.45;"' : ''}>
                  ${freeClaimed ? '✅' : `${pick('무료', 'Free', '無料')} ${t.freeLabel}`}
                </button>
                <button class="nb-btn nb-buy-pill gold" data-claim-prem="${t.level}" ${!unlocked || !save.seasonPassPremium || premClaimed ? 'disabled style="opacity:0.45;"' : ''}>
                  ${premClaimed ? '✅' : `${pick('프리미엄', 'Prem', '特別')} ${t.premLabel}`}
                </button>
              </div>
            `;
          }).join('')}
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('닫기', 'Close', '閉じる')}</button>
      </div>
    `;
    const buyBtn = this.modalEl.querySelector('#nb-buy-spass');
    if (buyBtn) {
      buyBtn.addEventListener('click', async () => {
        this.shopNotice = await this.cb.onBuyIapProduct('nb_season_pass_s1');
        this.renderSeasonPassModal();
      });
    }
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim-free]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onClaimSeasonTier(Number(btn.dataset.claimFree), false);
        this.renderSeasonPassModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-claim-prem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onClaimSeasonTier(Number(btn.dataset.claimPrem), true);
        this.renderSeasonPassModal();
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderShopModal(): void {
    const save = this.storage.getSave();
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card" style="max-height:84vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🛒 ${pick('오버드라이브 상점', 'Overdrive Shop', 'オーバードライブショップ')}</h3>
          <span class="nb-pill">💎 ${save.gems}</span>
        </div>
        ${
          this.shopNotice
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);font-size:11px;font-weight:800;color:#bae6fd;">${this.shopNotice}</div>`
            : ''
        }
        <div style="font-size:11px;font-weight:800;color:#94a3b8;">${pick(`전투 아이템 (보유: 🛡️ ${save.shields} · ⚡ ${save.reviveTickets})`, `Boost Items (Owned: 🛡️ ${save.shields} · ⚡ ${save.reviveTickets})`, `アイテム (所持: 🛡️ ${save.shields} · ⚡ ${save.reviveTickets})`)}</div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${SHOP_ITEMS.map((item) => {
            const li = locShopItem(item.id, item.title, item.desc);
            return `
            <div class="nb-shop-row">
              <div>
                <div style="font-size:13px;font-weight:800;">${item.icon} ${li.name}</div>
                <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${li.desc}</div>
              </div>
              <button class="nb-btn nb-buy-pill" data-buy-item="${item.id}">💎 ${item.priceGems}</button>
            </div>
          `;
          }).join('')}
        </div>

        <div style="font-size:11px;font-weight:800;color:#facc15;margin-top:4px;">${pick('스토어 패키지 (Google Play 결제)', 'Store Bundles (Google Play)', 'ストアパック (Google Play決済)')}</div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${IAP_PRODUCTS.map((p) => {
            const lp = locIap(p.sku, p.title, p.desc, p.badge);
            const ownedPass =
              ((p.kind === 'VIP_PASS' || p.kind === 'REMOVE_ADS') && save.adFreePass) ||
              (p.kind === 'SEASON_PASS' && save.seasonPassPremium);
            const first2x = p.kind === 'GEM_PACK' && !save.firstGemPurchaseDone;
            const badgeHtml = first2x
              ? `<span class="nb-stage-tag" style="color:#fde047;background:rgba(244,63,94,0.35);">🔥 ${pick('첫결제 2배', '1st Buy 2x', '初回2倍')}</span>`
              : lp.badge
                ? `<span class="nb-stage-tag" style="color:#fde047;background:rgba(250,204,21,0.2);">${lp.badge}</span>`
                : '';
            return `
              <div class="nb-shop-row ${p.kind === 'VIP_PASS' || p.kind === 'SEASON_PASS' ? 'vip' : ''}">
                <div>
                  <div style="font-size:12px;font-weight:900;">${lp.title} ${badgeHtml}</div>
                  <div style="font-size:10px;color:#cbd5e1;margin-top:2px;">${lp.desc}</div>
                </div>
                <button class="nb-btn nb-buy-pill ${p.kind === 'VIP_PASS' || p.kind === 'SEASON_PASS' ? 'gold' : ''}" data-buy-iap="${p.sku}" ${ownedPass ? 'disabled style="opacity:0.55;"' : ''}>
                  ${ownedPass ? pick('✅ 보유 중', '✅ Owned', '✅ 所持済') : fmtPrice(p.priceLabel)}
                </button>
              </div>
            `;
          }).join('')}
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('닫기', 'Close', '閉じる')}</button>
      </div>
    `;
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyShopItem(btn.dataset.buyItem as 'shield' | 'revive');
        this.renderShopModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy-iap]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this.shopNotice = await this.cb.onBuyIapProduct(btn.dataset.buyIap!);
        this.renderShopModal();
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private buildTrackLeaderboard(trackId: string, myScoreOverride?: number): {
    rows: Array<{ rank: number; name: string; score: number; isMe: boolean; tier: string }>;
    myRank: number;
  } {
    const tr = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();
    const myBest = Math.max(save.highScores[tr.id] || 0, myScoreOverride || 0);
    const scale =
      tr.difficulty === 'INSANE'
        ? 1.9
        : tr.difficulty === 'HARD'
          ? 1.55
          : tr.difficulty === 'NORMAL'
            ? 1.2
            : 1.0;
    const rivals: Array<{ name: string; score: number }> = [
      { name: 'NEO_PHANTOM', score: Math.round(48000 * scale) },
      { name: 'SEOUL_ACE', score: Math.round(39500 * scale) },
      { name: 'PULSE_KR', score: Math.round(32000 * scale) },
      { name: 'CYBER_VALKYRIE', score: Math.round(25500 * scale) },
      { name: 'DRIFT_K9', score: Math.round(19200 * scale) },
      { name: 'STARLIGHT_07', score: Math.round(13800 * scale) },
      { name: 'BEAT_RUNNER', score: Math.round(9200 * scale) },
      { name: 'SYNTH_NOVA', score: Math.round(5400 * scale) },
      { name: 'ROOKIE_X', score: Math.round(2200 * scale) },
    ];
    const combined = [
      ...rivals.map((r) => ({ ...r, isMe: false })),
      { name: `${profile.nickname} (나)`, score: myBest, isMe: true },
    ].sort((a, b) => b.score - a.score);

    const rows = combined.slice(0, 10).map((r, i) => ({
      rank: i + 1,
      name: r.name,
      score: r.score,
      isMe: r.isMe,
      tier: i === 0 ? 'S+' : i < 3 ? 'S' : i < 6 ? 'A' : 'B',
    }));
    const myRank = combined.findIndex((r) => r.isMe) + 1;
    return { rows, myRank };
  }

  private buildTotalLeaderboard(): {
    rows: Array<{ rank: number; name: string; score: number; isMe: boolean; tier: string }>;
    myRank: number;
  } {
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();
    const myTotal = BUILTIN_TRACKS.reduce((acc, t) => acc + (save.highScores[t.id] || 0), 0);
    const rivals = [
      { name: 'SEKAI_GOD_KR', score: 2450000 },
      { name: 'NEO_PHANTOM', score: 1980000 },
      { name: 'SEOUL_ACE', score: 1520000 },
      { name: 'PULSE_MASTER', score: 1180000 },
      { name: 'CYBER_VALKYRIE', score: 890000 },
      { name: 'DRIFT_K9', score: 620000 },
      { name: 'STARLIGHT_07', score: 410000 },
      { name: 'BEAT_RUNNER', score: 240000 },
      { name: 'ROOKIE_X', score: 95000 },
    ];
    const combined = [
      ...rivals.map((r) => ({ ...r, isMe: false })),
      { name: `${profile.nickname} (나)`, score: myTotal, isMe: true },
    ].sort((a, b) => b.score - a.score);
    const rows = combined.slice(0, 10).map((r, i) => ({
      rank: i + 1,
      name: r.name,
      score: r.score,
      isMe: r.isMe,
      tier: i === 0 ? 'S+' : i < 3 ? 'S' : i < 6 ? 'A' : 'B',
    }));
    const myRank = combined.findIndex((r) => r.isMe) + 1;
    return { rows, myRank };
  }

  private renderRankModal(): void {
    const tr = BUILTIN_TRACKS.find((t) => t.id === this.selectedTrackId) || BUILTIN_TRACKS[0];
    const board = this.rankTab === 'TOTAL' ? this.buildTotalLeaderboard() : this.buildTrackLeaderboard(tr.id);
    const { rows, myRank } = board;
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🏆 랭킹 보드</h3>
          <span class="nb-badge ${tr.difficulty}">${this.rankTab === 'TOTAL' ? '20곡 통합' : `LV.${tr.stageNo}`}</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button class="nb-btn nb-tab ${this.rankTab === 'TRACK' ? 'active' : ''}" id="nb-rtab-track">🎵 ${pick('선택 곡 TOP 10', 'Track TOP 10', '選択曲 TOP 10')}</button>
          <button class="nb-btn nb-tab ${this.rankTab === 'TOTAL' ? 'active' : ''}" id="nb-rtab-total">👑 ${pick('20스테이지 통합', 'All 20 Stages', '全20曲総合')}</button>
        </div>
        <div style="font-size:12px;color:#94a3b8;">
          ${this.rankTab === 'TOTAL' ? pick('20곡 합산 총점 랭킹', '20-Stage Total Score', '全20曲合計ランキング') : `${pick('선택 곡', 'Track', '選択曲')}: <strong style="color:#38bdf8;">ST.${String(tr.stageNo).padStart(2, '0')} ${tr.title}</strong>`} · ${pick('내 순위', 'My Rank', '順位')}: <strong style="color:${this.getFunRankTitle(myRank).color};">${this.getFunRankTitle(myRank).label}</strong>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:260px;overflow-y:auto;">
          ${rows
            .map(
              (r) => {
                const saveNow = this.storage.getSave();
                const myTitle = r.isMe ? PROFILE_TITLE_CATALOG.find((t) => t.id === saveNow.equippedTitle) : null;
                const rowBg = r.isMe
                  ? myTitle && myTitle.id !== 'none'
                    ? myTitle.badgeBg
                    : 'rgba(56,189,248,0.24)'
                  : 'rgba(30,41,59,0.65)';
                const rowBorder = r.isMe ? myTitle?.borderCss || '#38bdf8' : 'rgba(148,163,184,0.16)';
                const titleTag =
                  r.isMe && myTitle && myTitle.id !== 'none'
                    ? `<span style="font-size:9px;font-weight:900;padding:1px 5px;border-radius:999px;background:rgba(2,6,23,0.55);color:${myTitle.badgeColor};border:1px solid ${myTitle.borderCss};">${myTitle.label}</span>`
                    : '';
                return `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:10px;font-size:12px;background:${rowBg};border:1.5px solid ${rowBorder};">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="width:24px;color:${r.rank <= 3 ? '#facc15' : '#94a3b8'};">#${r.rank}</strong>
                  <span style="font-weight:${r.isMe ? '900' : '700'};color:${r.isMe ? '#fff' : '#cbd5e1'};">${r.name}</span>
                  ${titleTag}
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:10px;font-weight:900;color:#a855f7;">${r.tier}</span>
                  <strong style="color:#38bdf8;">${r.score.toLocaleString()}</strong>
                </div>
              </div>
            `;
              }
            )
            .join('')}
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('닫기', 'Close', '閉じる')}</button>
      </div>
    `;
    this.modalEl.querySelector('#nb-rtab-track')!.addEventListener('click', () => {
      this.rankTab = 'TRACK';
      this.renderRankModal();
    });
    this.modalEl.querySelector('#nb-rtab-total')!.addEventListener('click', () => {
      this.rankTab = 'TOTAL';
      this.renderRankModal();
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private closeModal(): void {
    if (this.activeModal === 'SETTINGS') this.cb.onStopCalibrate();
    this.activeModal = 'NONE';
    this.modalEl.classList.add('nb-hidden');
    this.renderLobby();
  }

  private renderSkinModal(): void {
    const save = this.storage.getSave();
    const tabBody =
      this.decorTab === 'DECORS'
        ? `<div style="font-size:11px;font-weight:800;color:#facc15;">${pick('플레이 화면 주변 배치 요소 8종 (원하는 요소 ON/OFF)', '8 Stage Decors (Toggle ON/OFF freely)', 'ステージ演出 8種 (自由にON/OFF)')}</div>
           <div style="display:flex;flex-direction:column;gap:6px;">
             ${STAGE_DECORS.map((d) => {
               const owned = save.unlockedDecors.includes(d.id);
               const on = save.equippedDecors.includes(d.id);
               const ld = locDecor(d.id, d.name, d.desc);
               return `
                 <div class="nb-shop-row ${on ? 'vip' : ''}">
                   <div>
                     <div style="font-size:12px;font-weight:900;">${d.icon} ${ld.name}</div>
                     <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${ld.desc}</div>
                   </div>
                   <button class="nb-btn nb-buy-pill ${on ? 'gold' : ''}" data-decor="${d.id}">
                     ${on ? pick('✅ 배치 중', '✅ Active', '✅ 配置中') : owned ? pick('배치하기', 'Place', '配置する') : `💎 ${d.priceGems}`}
                   </button>
                 </div>
               `;
             }).join('')}
           </div>`
        : this.decorTab === 'NOTES'
          ? `<div style="font-size:11px;font-weight:800;color:#38bdf8;">${pick('프리미엄 네온 바 모양 7종 (내려오는 노트 실루엣 즉시 변경!)', '7 Premium Neon Bar Shapes (Instant silhouette swap!)', 'プレミアムノーツ形状 7種 (落下バーの形を即時変更！)')}</div>
             <div style="display:flex;flex-direction:column;gap:6px;">
               ${NOTE_SKINS.map((ns) => {
                 const owned = save.unlockedNoteSkins.includes(ns.id);
                 const eq = save.equippedNoteSkin === ns.id;
                 const ln = locNoteSkin(ns.id, ns.name, ns.desc);
                 const svgMap: Record<NoteSkinId, string> = {
                   classic_neon: `<rect x="4" y="6" width="44" height="14" rx="4" fill="#22d3ee" fill-opacity="0.7" stroke="#cffafe" stroke-width="2"/>`,
                   crystal_glass: `<polygon points="10,5 42,5 48,11 48,15 42,21 10,21 4,15 4,11" fill="#38bdf8" fill-opacity="0.6" stroke="#ffffff" stroke-width="1.8"/>`,
                   neon_capsule: `<rect x="4" y="6" width="44" height="14" rx="7" fill="#f472b6" fill-opacity="0.78" stroke="#fbcfe8" stroke-width="2"/><rect x="11" y="9" width="30" height="3" rx="1.5" fill="#ffffff"/>`,
                   cyber_blade: `<polygon points="12,5 40,5 49,13 40,21 12,21 3,13" fill="#a855f7" fill-opacity="0.85" stroke="#ffffff" stroke-width="1.8"/>`,
                   chevron_wing: `<polygon points="4,6 26,11 48,6 44,17 26,22 8,17" fill="#fbbf24" fill-opacity="0.82" stroke="#ffffff" stroke-width="1.8"/>`,
                   star_jewel: `<rect x="4" y="6" width="44" height="14" rx="4" fill="#f472b6" fill-opacity="0.72" stroke="#fef08a" stroke-width="1.8"/><polygon points="26,5 28.5,10.5 34,13 28.5,15.5 26,21 23.5,15.5 18,13 23.5,10.5" fill="#ffffff"/>`,
                   holo_rainbow: `<rect x="8" y="6" width="36" height="14" rx="4" fill="url(#holoG)" stroke="#ffffff" stroke-width="1.8"/><rect x="2" y="10" width="4" height="6" fill="#fff"/><rect x="46" y="10" width="4" height="6" fill="#fff"/>`,
                 };
                 return `
                   <div class="nb-shop-row ${eq ? 'vip' : ''}">
                     <div style="display:flex;align-items:center;gap:9px;min-width:0;">
                       <svg width="52" height="26" viewBox="0 0 52 26" style="flex-shrink:0;filter:drop-shadow(0 0 6px rgba(56,189,248,0.65));">
                         <defs><linearGradient id="holoG" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#22d3ee"/><stop offset="50%" stop-color="#f472b6"/><stop offset="100%" stop-color="#fde047"/></linearGradient></defs>
                         ${svgMap[ns.id]}
                       </svg>
                       <div style="min-width:0;">
                         <div style="font-size:12px;font-weight:900;">${ns.icon} ${ln.name}</div>
                         <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${ln.desc}</div>
                       </div>
                     </div>
                     <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-nskin="${ns.id}">
                       ${eq ? pick('✅ 장착 중', '✅ Equipped', '✅ 装備中') : owned ? pick('장착하기', 'Equip', '装備する') : `💎 ${ns.priceGems}`}
                     </button>
                   </div>
                 `;
               }).join('')}
             </div>`
          : this.decorTab === 'EFFECTS'
            ? `<div style="font-size:11px;font-weight:800;color:#67e8f9;">⚡ ${pick('터치 하늘 빛기둥 모양 5종 (눌렀을 때 솟는 빔 디자인!)', '5 Skyward Tap Light-Pillar Shapes!', 'タッチ光の柱デザイン 5種！')}</div>
               <div style="display:flex;flex-direction:column;gap:6px;">
                 ${BEAM_SHAPE_CATALOG.map((bm) => {
                   const owned = save.unlockedBeamShapes.includes(bm.id);
                   const eq = save.equippedBeamShape === bm.id;
                   const lb = locBeamShape(bm.id, bm.name, bm.desc);
                   const beamSvg: Record<BeamShapeId, string> = {
                     classic_beam: `<polygon points="10,28 22,28 19,2 13,2" fill="#22d3ee" fill-opacity="0.7"/><rect x="14.5" y="4" width="3" height="24" fill="#ffffff"/>`,
                     lightning_bolt: `<polyline points="16,28 11,20 19,14 12,8 18,2" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linejoin="round"/><polyline points="16,28 11,20 19,14 12,8 18,2" fill="none" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>`,
                     plasma_helix: `<path d="M12,28 Q22,21 12,14 Q22,7 12,2" fill="none" stroke="#f472b6" stroke-width="3"/><path d="M20,28 Q10,21 20,14 Q10,7 20,2" fill="none" stroke="#ffffff" stroke-width="2"/>`,
                     cyber_prism: `<polygon points="16,4 22,9 16,14 10,9" fill="none" stroke="#ffffff" stroke-width="2"/><polygon points="16,14 23,20 16,26 9,20" fill="none" stroke="#22d3ee" stroke-width="2.2"/>`,
                     aurora_flame: `<path d="M8,28 Q10,16 16,2 Q22,16 24,28 Z" fill="url(#beamAur)"/>`,
                   };
                   return `
                     <div class="nb-shop-row ${eq ? 'vip' : ''}">
                       <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                         <svg width="32" height="30" viewBox="0 0 32 30" style="flex-shrink:0;filter:drop-shadow(0 0 5px rgba(56,189,248,0.7));">
                           <defs><linearGradient id="beamAur" x1="0%" y1="100%" x2="0%" y2="0%"><stop offset="0%" stop-color="#fde047"/><stop offset="50%" stop-color="#f472b6"/><stop offset="100%" stop-color="#22d3ee"/></linearGradient></defs>
                           ${beamSvg[bm.id]}
                         </svg>
                         <div style="min-width:0;">
                           <div style="font-size:12px;font-weight:900;">${bm.icon} ${lb.name}</div>
                           <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${lb.desc}</div>
                         </div>
                       </div>
                       <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-beam="${bm.id}">
                         ${eq ? pick('✅ 적용 중', '✅ Active', '✅ 適用中') : owned ? pick('적용하기', 'Apply', '適用する') : `💎 ${bm.priceGems}`}
                       </button>
                     </div>
                   `;
                 }).join('')}
               </div>
               <div style="font-size:11px;font-weight:800;color:#fde047;margin-top:8px;">✨ ${pick('판정 히트 이펙트 (타격 시 폭발 연출)', 'Hit Burst Effects', 'ヒット爆発エフェクト')}</div>
               <div style="display:flex;flex-direction:column;gap:6px;">
                 ${HIT_EFFECT_CATALOG.map((ef) => {
                   const owned = save.unlockedHitEffects.includes(ef.id);
                   const eq = save.equippedHitEffect === ef.id;
                   const le = locHitEffect(ef.id, ef.name, ef.desc);
                   return `
                     <div class="nb-shop-row ${eq ? 'vip' : ''}">
                       <div>
                         <div style="font-size:12px;font-weight:900;">${ef.icon} ${le.name}</div>
                         <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${le.desc}</div>
                       </div>
                       <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-heffect="${ef.id}">
                         ${eq ? pick('✅ 적용 중', '✅ Active', '✅ 適用中') : owned ? pick('적용하기', 'Apply', '適用する') : `💎 ${ef.priceGems}`}
                       </button>
                     </div>
                   `;
                 }).join('')}
               </div>
               <div style="font-size:11px;font-weight:800;color:#f472b6;margin-top:8px;">👑 ${pick('랭킹판 발광 칭호 & 프레임', 'Glowing Rank Titles & Frames', 'ランキング発光称号＆枠')}</div>
               <div style="display:flex;flex-direction:column;gap:6px;">
                 ${PROFILE_TITLE_CATALOG.map((tl) => {
                   const owned = save.unlockedTitles.includes(tl.id);
                   const eq = save.equippedTitle === tl.id;
                   const lt = locTitle(tl.id, tl.label, tl.desc);
                   return `
                     <div class="nb-shop-row ${eq ? 'vip' : ''}" style="border-color:${tl.borderCss};">
                       <div>
                         <div style="font-size:12px;font-weight:900;color:${tl.badgeColor};">${lt.name}</div>
                         <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${lt.desc}</div>
                       </div>
                       <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-ptitle="${tl.id}">
                         ${eq ? pick('✅ 장착 중', '✅ Equipped', '✅ 装備中') : owned ? pick('장착하기', 'Equip', '装備する') : `💎 ${tl.priceGems}`}
                       </button>
                     </div>
                   `;
                 }).join('')}
               </div>`
            : `<div style="font-size:11px;font-weight:800;color:#f472b6;">${pick('커스텀 타격음 팩 4종', '4 Custom Hit-Sound Packs', 'カスタム打鍵音 4種')}</div>
             <div style="display:flex;flex-direction:column;gap:6px;">
               ${HIT_SOUND_PACKS.map((sp) => {
                 const owned = save.unlockedHitSounds.includes(sp.id);
                 const eq = save.equippedHitSound === sp.id;
                 const ls = locHitSound(sp.id, sp.name, sp.desc);
                 return `
                   <div class="nb-shop-row ${eq ? 'vip' : ''}">
                     <div>
                       <div style="font-size:12px;font-weight:900;">${sp.icon} ${ls.name}</div>
                       <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${ls.desc}</div>
                     </div>
                     <button class="nb-btn nb-buy-pill ${eq ? 'gold' : ''}" data-hsound="${sp.id}">
                       ${eq ? pick('✅ 적용 중', '✅ Active', '✅ 適用中') : owned ? pick('적용하기', 'Apply', '適用する') : `💎 ${sp.priceGems}`}
                     </button>
                   </div>
                 `;
               }).join('')}
             </div>
             <div style="font-size:11px;font-weight:800;color:#94a3b8;margin-top:6px;">${pick('하이웨이 컬러 테마', 'Highway Color Themes', 'カラーテーマ')}</div>
             <div class="nb-skin-grid">
               ${BALL_SKINS.map((sk) => {
                 const owned = save.unlockedSkins.includes(sk.id);
                 const eq = save.equippedSkin === sk.id;
                 const hex = '#' + sk.color.toString(16).padStart(6, '0');
                 return `
                   <button class="nb-btn nb-skin-item ${eq ? 'equipped' : ''}" data-skin="${sk.id}" data-price="${sk.priceGems}">
                     <div class="nb-swatch" style="background:${hex};color:${hex};"></div>
                     <div style="font-size:12px;font-weight:800;">${sk.name}</div>
                     <div style="font-size:11px;color:#94a3b8;margin-top:3px;">
                       ${eq ? pick('✅ 장착 중', '✅ Equipped', '✅ 装備中') : owned ? pick('장착하기', 'Equip', '装備する') : `💎 ${sk.priceGems}`}
                     </div>
                   </button>
                 `;
               }).join('')}
             </div>`;

    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card" style="max-height:84vh;overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🎛️ ${pick('스테이지 & 스킨 꾸미기', 'Stage & Skin Studio', 'ステージ＆スキン設定')}</h3>
          <span class="nb-pill">💎 ${save.gems}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px;">
          <button class="nb-btn nb-tab ${this.decorTab === 'DECORS' ? 'active' : ''}" id="nb-dtab-decors">🔊 ${pick('주변', 'Stage', '演出')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'NOTES' ? 'active' : ''}" id="nb-dtab-notes">💎 ${pick('노트', 'Notes', 'ノーツ')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'EFFECTS' ? 'active' : ''}" id="nb-dtab-effects">✨ ${pick('이펙트', 'FX', '光柱')}</button>
          <button class="nb-btn nb-tab ${this.decorTab === 'SOUNDS' ? 'active' : ''}" id="nb-dtab-sounds">🎹 ${pick('키음', 'SFX', '効果音')}</button>
        </div>
        ${
          this.shopNotice
            ? `<div style="padding:7px 10px;border-radius:10px;background:rgba(56,189,248,0.18);border:1px solid rgba(56,189,248,0.45);font-size:11px;font-weight:800;color:#bae6fd;">${this.shopNotice}</div>`
            : ''
        }
        ${tabBody}
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('닫기', 'Close', '閉じる')}</button>
      </div>
    `;
    this.modalEl.querySelector('#nb-dtab-decors')!.addEventListener('click', () => {
      this.decorTab = 'DECORS';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-notes')!.addEventListener('click', () => {
      this.decorTab = 'NOTES';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-effects')!.addEventListener('click', () => {
      this.decorTab = 'EFFECTS';
      this.renderSkinModal();
    });
    this.modalEl.querySelector('#nb-dtab-sounds')!.addEventListener('click', () => {
      this.decorTab = 'SOUNDS';
      this.renderSkinModal();
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-decor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrToggleDecor(btn.dataset.decor as StageDecorId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-nskin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrEquipNoteSkin(btn.dataset.nskin as NoteSkinId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-hsound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrEquipHitSound(btn.dataset.hsound as HitSoundPackId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-heffect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrEquipHitEffect(btn.dataset.heffect as HitEffectId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-beam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrEquipBeamShape(btn.dataset.beam as BeamShapeId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-ptitle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopNotice = this.cb.onBuyOrEquipTitle(btn.dataset.ptitle as ProfileTitleId);
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onEquipOrBuySkin(btn.dataset.skin!, Number(btn.dataset.price));
        this.renderSkinModal();
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderSettingsModal(): void {
    const save = this.storage.getSave();
    const syncMs = Math.round(save.syncOffsetSec * 1000);
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <h3>⚙️ ${pick('싱크 보정 & 조작 설정', 'Sync & Speed Settings', 'タイミング＆速度設定')}</h3>
        <div class="nb-slider-row">
          <div style="display:flex;justify-content:space-between;">
            <span>🎧 ${pick('블루투스 오디오 싱크', 'Audio Sync Offset', 'オーディオ遅延補正')}</span>
            <strong id="nb-sync-val">${syncMs >= 0 ? '+' : ''}${syncMs} ms</strong>
          </div>
          <input type="range" id="nb-sync-range" min="-200" max="200" step="5" value="${syncMs}">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="nb-btn nb-sec-btn" id="nb-cal-start">🎵 ${pick('4-Tap 비프 시작', 'Start 4-Tap Beep', '4タップ調整開始')}</button>
          <button class="nb-btn nb-play-btn" style="padding:10px;font-size:13px;" id="nb-cal-tap">👆 ${pick('박자 맞춰 탭!', 'Tap on Beat!', 'リズムに合わせてタップ')}</button>
        </div>
        <div id="nb-cal-msg" style="font-size:11px;color:#94a3b8;text-align:center;">${pick('비프음에 맞춰 4번 탭하면 자동 보정됩니다.', 'Tap 4 times on the beep to auto-calibrate.', 'ビープ音に合わせて4回タップで自動補正します。')}</div>

        <div class="nb-slider-row" style="margin-top:4px;">
          <div style="display:flex;justify-content:space-between;">
            <span>⚡ ${pick('노트 낙하 속도 (스피드)', 'Note Fall Speed', 'ノーツ落下速度')}</span>
            <strong id="nb-sens-val">${save.noteSpeed.toFixed(1)}</strong>
          </div>
          <input type="range" id="nb-sens-range" min="6.0" max="12.0" step="0.5" value="${save.noteSpeed}">
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('저장 후 닫기', 'Save & Close', '保存して閉じる')}</button>
      </div>
    `;

    const syncRange = this.modalEl.querySelector<HTMLInputElement>('#nb-sync-range')!;
    const syncVal = this.modalEl.querySelector<HTMLElement>('#nb-sync-val')!;
    syncRange.addEventListener('input', () => {
      const ms = Number(syncRange.value);
      syncVal.textContent = `${ms >= 0 ? '+' : ''}${ms} ms`;
      this.cb.onSyncOffsetChanged(ms / 1000);
    });

    const sensRange = this.modalEl.querySelector<HTMLInputElement>('#nb-sens-range')!;
    const sensVal = this.modalEl.querySelector<HTMLElement>('#nb-sens-val')!;
    sensRange.addEventListener('input', () => {
      const v = Number(sensRange.value);
      sensVal.textContent = v.toFixed(1);
      this.cb.onSensitivityChanged(v);
    });

    const calMsg = this.modalEl.querySelector<HTMLElement>('#nb-cal-msg')!;
    this.modalEl.querySelector('#nb-cal-start')!.addEventListener('click', () => {
      this.cb.onStartCalibrateTick();
      calMsg.textContent = '비프음이 울릴 때마다 오른쪽 버튼을 4번 탭하세요!';
      calMsg.style.color = '#38bdf8';
    });
    this.modalEl.querySelector('#nb-cal-tap')!.addEventListener('click', () => {
      const measuredSec = this.cb.onCalibrateTap();
      if (measuredSec !== null) {
        const ms = Math.round(measuredSec * 1000);
        syncRange.value = String(ms);
        syncVal.textContent = `${ms >= 0 ? '+' : ''}${ms} ms`;
        calMsg.textContent = `✅ 자동 보정 완료: ${ms >= 0 ? '+' : ''}${ms} ms 적용됨!`;
        calMsg.style.color = '#34d399';
      } else {
        calMsg.textContent = '탭 인식됨! 계속 맞춰서 탭하세요...';
      }
    });

    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderLoginGate(): void {
    window.AndroidAds?.setBannerVisible?.(false);
    this.loginEl.classList.remove('nb-hidden');
    this.loginEl.innerHTML = `
      <div class="nb-glass nb-card" style="max-width:360px;width:90%;padding:26px 20px;gap:12px;text-align:center;border:1.5px solid rgba(56,189,248,0.45);box-shadow:0 16px 48px rgba(0,0,0,0.65);">
        <div style="font-size:30px;font-weight:900;font-style:italic;letter-spacing:1.2px;background:linear-gradient(90deg,#38bdf8,#f472b6,#facc15);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">PULSELANE</div>
        <div style="font-size:12px;color:#cbd5e1;line-height:1.5;word-break:keep-all;">
          ${pick(
            '기기에 등록된 계정으로 아이디·비밀번호 입력 없이<br/>원터치 로그인하고 실시간 글로벌 랭킹에 도전하세요!',
            '1-tap sign in with your device account — no password needed.<br/>Compete on the live global leaderboard!',
            '端末のアカウントでID・パスワード不要のワンタップログイン。<br/>リアルタイム世界ランキングに挑戦しよう！'
          )}
        </div>
        <div id="nb-login-status" style="font-size:11px;color:#67e8f9;min-height:16px;"></div>
        <button class="nb-btn" data-first-login="GOOGLE" style="padding:14px;border-radius:14px;font-weight:900;font-size:14px;background:#ffffff;color:#0f172a;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(255,255,255,0.18);">
          <span style="font-weight:900;color:#4285F4;font-size:16px;">G</span>
          <span>${pick('Google로 원터치 로그인', 'Continue with Google', 'Googleでログイン')}</span>
        </button>
        <button class="nb-btn" data-first-login="KAKAO" style="padding:14px;border-radius:14px;font-weight:900;font-size:14px;background:#FEE500;color:#191919;display:flex;align-items:center;justify-content:center;gap:8px;box-shadow:0 4px 14px rgba(254,229,0,0.22);">
          <span>💬</span>
          <span>${pick('카카오로 원터치 로그인', 'Continue with Kakao', 'Kakaoでログイン')}</span>
        </button>
        <button class="nb-btn" data-first-login="APPLE" style="padding:14px;border-radius:14px;font-weight:900;font-size:14px;background:#0f172a;color:#ffffff;border:1px solid rgba(255,255,255,0.28);display:flex;align-items:center;justify-content:center;gap:8px;">
          <span style="font-size:16px;"></span>
          <span>${pick('Apple로 원터치 로그인', 'Continue with Apple', 'Appleでログイン')}</span>
        </button>
        <button class="nb-btn" id="nb-login-guest" style="margin-top:4px;padding:10px;border-radius:10px;background:transparent;color:#94a3b8;font-size:12px;font-weight:700;text-decoration:underline;">
          ${pick('게스트로 먼저 시작하기', 'Continue as Guest', 'ゲストで始める')}
        </button>
      </div>
    `;

    const statusEl = this.loginEl.querySelector<HTMLElement>('#nb-login-status')!;
    this.loginEl.querySelectorAll<HTMLButtonElement>('[data-first-login]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const prov = btn.dataset.firstLogin as Exclude<SocialProvider, 'GUEST'>;
        statusEl.textContent = pick('기기 계정 확인 중...', 'Connecting device account...', 'アカウント確認中...');
        const prof = await this.auth.signInWithProvider(prov);
        if (prof) {
          this.loginEl.classList.add('nb-hidden');
          this.renderLobby(true);
          void this.syncServerRank();
        } else {
          statusEl.textContent = pick('계정 선택이 취소되었습니다. 다시 선택해 주세요.', 'Sign-in cancelled. Please try again.', 'キャンセルされました。もう一度お試しください。');
        }
      });
    });

    this.loginEl.querySelector('#nb-login-guest')!.addEventListener('click', () => {
      this.auth.continueAsGuest();
      this.loginEl.classList.add('nb-hidden');
      this.renderLobby(true);
      void this.syncServerRank();
    });
  }

  private renderAuthModal(): void {
    const profile = this.auth.getProfile();
    const providers: Array<{ id: Exclude<SocialProvider, 'GUEST'>; label: string; bg: string; color: string; border?: string }> = [
      { id: 'GOOGLE', label: pick('G  Google로 원터치 로그인', 'G  Continue with Google', 'G  Googleでログイン'), bg: '#ffffff', color: '#0f172a' },
      { id: 'KAKAO', label: pick('💬  카카오로 원터치 로그인', '💬  Continue with Kakao', '💬  Kakaoでログイン'), bg: '#FEE500', color: '#191919' },
      { id: 'APPLE', label: pick('  Apple로 원터치 로그인', '  Continue with Apple', '  Appleでログイン'), bg: '#0f172a', color: '#ffffff', border: '1px solid rgba(255,255,255,0.28)' },
    ];
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <h3>👤 ${pick('계정 및 랭킹 닉네임', 'Account & Ranking Profile', 'アカウント＆ランキング名')}</h3>
        <div style="font-size:12px;color:#94a3b8;line-height:1.45;">
          ${pick('현재 로그인', 'Signed in', '現在')}: <strong style="color:#38bdf8;">${profile.nickname}</strong> (${profile.provider})<br/>
          ${pick('로그인한 계정과 닉네임이 실시간 서버 랭킹에 바로 반영됩니다.', 'Your linked account & nickname are used on the live global leaderboard.', '連携アカウントとニックネームがリアルタイムランキングに反映されます。')}
        </div>
        <div style="display:flex;gap:6px;">
          <input id="nb-nick-input" type="text" maxlength="16" value="${profile.nickname.replace(/"/g, '&quot;')}" placeholder="${pick('랭킹 닉네임 입력', 'Ranking nickname', 'ニックネーム')}" style="flex:1;padding:10px 12px;border-radius:10px;border:1px solid rgba(56,189,248,0.4);background:rgba(15,23,42,0.9);color:#f8fafc;font-size:13px;font-weight:700;outline:none;pointer-events:auto;" />
          <button class="nb-btn" id="nb-nick-save" style="padding:10px 14px;border-radius:10px;background:#0284c7;color:#fff;font-weight:800;font-size:12px;">${pick('저장', 'Save', '保存')}</button>
        </div>
        ${providers
          .map(
            (p) =>
              `<button class="nb-btn" data-prov="${p.id}" style="padding:12px;border-radius:12px;font-weight:800;font-size:13px;background:${p.bg};color:${p.color};${p.border ? `border:${p.border};` : ''}">${p.label}</button>`
          )
          .join('')}
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">${pick('닫기', 'Close', '閉じる')}</button>
      </div>
    `;
    this.modalEl.querySelector('#nb-nick-save')!.addEventListener('click', () => {
      const inp = this.modalEl.querySelector<HTMLInputElement>('#nb-nick-input')!;
      this.auth.updateNickname(inp.value);
      this.closeModal();
      void this.syncServerRank();
    });
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-prov]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const prof = await this.auth.signInWithProvider(btn.dataset.prov as Exclude<SocialProvider, 'GUEST'>);
        if (prof) {
          this.closeModal();
          void this.syncServerRank();
        }
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderRevivePrompt(canFreeRevive: boolean, canReviveMore: boolean, progressRatio: number, failureCause: FailureCause): void {
    const save = this.storage.getSave();
    const canUseTicket = canReviveMore && save.reviveTickets > 0;
    const canUseGems = canReviveMore && save.gems >= GAME_CONFIG.REVIVE_GEM_COST;
    const showEmergency = canReviveMore && progressRatio >= 0.72 && !save.emergencyOfferUsed;
    this.reviveEl.innerHTML = `
      <div class="nb-glass nb-card" style="text-align:center;">
        <h3>💔 ${pick(`라이프 소진! (${Math.round(progressRatio * 100)}% 진행)`, `OUT OF LIFE! (${Math.round(progressRatio * 100)}%)`, `ライフ切れ！(${Math.round(progressRatio * 100)}%)`)}</h3>
        <div class="nb-failure-reason" id="nb-failure-reason">${failureHint(failureCause)}</div>
        <div style="font-size:12px;line-height:1.4;color:#94a3b8;word-break:keep-all;">
          ${
            canReviveMore
              ? pick('라이프 100% 충전 후 체크포인트에서 즉시 재개됩니다.', 'Resume immediately at 100% HP from checkpoint.', 'ライフ100%回復してチェックポイントから即再開！')
              : pick('이번 판 최대 부활 횟수(2회)를 모두 사용했습니다.', 'Max revives (2) used for this run.', 'このプレイの最大復活回数(2回)を使い切りました。')
          }
        </div>
        ${
          showEmergency
            ? `<button class="nb-btn nb-buy-pill gold" id="nb-revive-emergency" style="padding:12px;font-size:12px;width:100%;">🔥 ${pick(`1회 한정 긴급 탈출 팩 (${fmtPrice('₩1,200')} · 실드5+부활3)`, `1-Time Emergency Pack (${fmtPrice('₩1,200')} · 5 Shields+3 Revives)`, `1回限定緊急復活パック (${fmtPrice('₩1,200')}・シールド5+復活3)`)}</button>`
            : ''
        }
        ${
          canReviveMore && canFreeRevive
            ? `<button class="nb-btn nb-play-btn" id="nb-revive-free">✨ ${pick('무료 체크포인트 부활 (1회 무료)', 'Free Checkpoint Revive (1 Free)', '無料チェックポイント復活 (1回無料)')}</button>`
            : ''
        }
        ${
          canUseTicket
            ? `<button class="nb-btn nb-play-btn" id="nb-revive-ticket">⚡ ${pick(`즉시 부활권 사용 (보유 ${save.reviveTickets}장)`, `Use Revive Ticket (${save.reviveTickets} left)`, `復活チケット使用 (所持 ${save.reviveTickets})`)}</button>`
            : ''
        }
        ${
          canUseGems
            ? `<button class="nb-btn nb-sec-btn nb-shop-btn" id="nb-revive-gems">💎 ${GAME_CONFIG.REVIVE_GEM_COST} 젬으로 즉시 부활 (보유 ${save.gems})</button>`
            : ''
        }
        ${
          canReviveMore && !canFreeRevive
            ? `<button class="nb-btn nb-play-btn" id="nb-revive-ad">${save.adFreePass ? '👑 VIP 광고 스킵 즉시 부활' : '🎬 리워드 광고 보고 이어하기'}</button>`
            : ''
        }
        <button class="nb-btn nb-sec-btn" id="nb-revive-stop">결과 보기 · 다시 도전</button>
      </div>
    `;
    const emergBtn = this.reviveEl.querySelector('#nb-revive-emergency');
    if (emergBtn) emergBtn.addEventListener('click', () => void this.cb.onBuyEmergencyOffer());
    const freeBtn = this.reviveEl.querySelector('#nb-revive-free');
    if (freeBtn) freeBtn.addEventListener('click', () => this.cb.onReviveFree());
    const ticketBtn = this.reviveEl.querySelector('#nb-revive-ticket');
    if (ticketBtn) ticketBtn.addEventListener('click', () => this.cb.onReviveTicket());
    const gemsBtn = this.reviveEl.querySelector('#nb-revive-gems');
    if (gemsBtn) gemsBtn.addEventListener('click', () => this.cb.onReviveGems());
    const adBtn = this.reviveEl.querySelector('#nb-revive-ad');
    if (adBtn) adBtn.addEventListener('click', () => void this.cb.onReviveVoluntaryAd());
    this.reviveEl.querySelector('#nb-revive-stop')!.addEventListener('click', () => this.cb.onGiveUpToResult());
  }

  private renderResult(res: {
    trackId: string;
    cleared: boolean;
    score: number;
    maxCombo: number;
    perfects: number;
    greats: number;
    goods: number;
    bads: number;
    misses: number;
    isFullCombo: boolean;
    isAllPerfect: boolean;
    gemsEarned: number;
  }): void {
    const { myRank } = this.buildTrackLeaderboard(res.trackId, res.score);
    const curTrackIdx = BUILTIN_TRACKS.findIndex((t) => t.id === res.trackId);
    const curTrack = curTrackIdx >= 0 ? BUILTIN_TRACKS[curTrackIdx] : BUILTIN_TRACKS[0];
    const nextTrack = curTrackIdx >= 0 && curTrackIdx + 1 < BUILTIN_TRACKS.length ? BUILTIN_TRACKS[curTrackIdx + 1] : null;
    const totalNotes = Math.max(1, res.perfects + res.greats + res.goods + res.bads + res.misses);
    const accPct = Math.round(((res.perfects + res.greats * 0.7 + res.goods * 0.4) / totalNotes) * 100);

    const rankLetter = !res.cleared
      ? 'C'
      : res.isAllPerfect || accPct >= 98
        ? 'S+'
        : res.isFullCombo || accPct >= 92
          ? 'S'
          : accPct >= 82
            ? 'A'
            : 'B';
    const rankBg =
      rankLetter === 'S+'
        ? 'linear-gradient(135deg,#fde047,#f472b6,#22d3ee)'
        : rankLetter === 'S'
          ? 'linear-gradient(135deg,#facc15,#f97316)'
          : rankLetter === 'A'
            ? 'linear-gradient(135deg,#ec4899,#a855f7)'
            : rankLetter === 'B'
              ? 'linear-gradient(135deg,#38bdf8,#6366f1)'
              : 'linear-gradient(135deg,#64748b,#334155)';
    const stars = !res.cleared ? 1 : rankLetter === 'S+' || rankLetter === 'S' ? 3 : rankLetter === 'A' ? 2 : 1;

    const titleHtml = res.isAllPerfect
      ? `<div style="display:inline-block;padding:4px 14px;border-radius:999px;background:linear-gradient(90deg,rgba(250,204,21,0.28),rgba(244,114,182,0.32),rgba(34,211,238,0.28));border:1px solid #fde047;color:#fef08a;font-size:13px;font-weight:900;letter-spacing:1px;">🌈 ${pick('ALL PERFECT! 완벽한 공연!', 'ALL PERFECT! FLAWLESS SHOW!', 'ALL PERFECT! 完璧なライブ！')}</div>`
      : res.isFullCombo
        ? `<div style="display:inline-block;padding:4px 14px;border-radius:999px;background:rgba(244,114,182,0.28);border:1px solid #f472b6;color:#fbcfe8;font-size:13px;font-weight:900;letter-spacing:1px;">✨ ${pick('FULL COMBO! 환상적인 리듬!', 'FULL COMBO! AMAZING RHYTHM!', 'FULL COMBO! 最高のリズム！')}</div>`
        : res.cleared
          ? `<div style="display:inline-block;padding:4px 14px;border-radius:999px;background:rgba(56,189,248,0.24);border:1px solid #38bdf8;color:#bae6fd;font-size:13px;font-weight:900;letter-spacing:1px;">🎉 ${pick('LIVE CLEAR! 신나는 완주!', 'LIVE CLEAR! GREAT SHOW!', 'LIVE CLEAR! ナイス演奏！')}</div>`
          : `<div style="display:inline-block;padding:4px 14px;border-radius:999px;background:rgba(244,63,94,0.24);border:1px solid #fb7185;color:#fecdd3;font-size:13px;font-weight:900;">💔 ${pick('아쉽다! 다시 도전해 보세요!', 'SO CLOSE! TRY AGAIN!', '惜しい！もう一度挑戦！')}</div>`;

    const confettiCols = ['#22d3ee', '#f472b6', '#fde047', '#34d399', '#a855f7', '#fb923c'];
    const confettiHtml = res.cleared
      ? `<div class="nb-confetti-wrap">${Array.from({ length: 24 }, (_, i) => {
          const left = ((i * 37 + 11) % 96) + 2;
          const dur = (2.4 + (i % 5) * 0.45).toFixed(2);
          const delay = ((i % 8) * 0.22).toFixed(2);
          const col = confettiCols[i % confettiCols.length];
          return `<span class="nb-confetti" style="left:${left}%;background:${col};color:${col};animation-duration:${dur}s;animation-delay:-${delay}s;"></span>`;
        }).join('')}</div>`
      : '';

    this.resultEl.innerHTML = `
      ${confettiHtml}
      <div class="nb-glass nb-card nb-res-card">
        <div style="font-size:11px;font-weight:800;color:#94a3b8;letter-spacing:0.6px;">
          ST.${String(curTrack.stageNo).padStart(2, '0')} · ${curTrack.title}
        </div>
        ${titleHtml}
        <div class="nb-rank-emblem-wrap">
          ${res.cleared ? '<div class="nb-rank-sunburst"></div>' : ''}
          <div class="nb-rank-stamp" style="background:${rankBg};box-shadow:0 0 28px rgba(250,204,21,0.55);">${rankLetter}</div>
        </div>
        <div class="nb-res-stars">
          ${[0, 1, 2]
            .map(
              (idx) =>
                `<span class="nb-res-star" style="animation-delay:${(0.14 + idx * 0.14).toFixed(2)}s;${
                  idx < stars ? '' : 'filter:grayscale(1) opacity(0.28);'
                }">⭐</span>`
            )
            .join('')}
        </div>
        <div id="nb-res-score-roll" style="font-size:40px;font-weight:900;letter-spacing:0.5px;background:linear-gradient(90deg,#ffffff,#67e8f9,#fde047);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 0 14px rgba(56,189,248,0.55));">0</div>
        <div class="nb-res-pills">
          <span class="nb-res-pill" style="color:${this.getFunRankTitle(myRank).color};border-color:rgba(250,204,21,0.5);">${this.getFunRankTitle(myRank).label}</span>
          <span class="nb-res-pill" style="color:#f472b6;border-color:rgba(244,114,182,0.5);">🔥 ${res.maxCombo} COMBO</span>
          <span class="nb-res-pill" style="color:#67e8f9;border-color:rgba(34,211,238,0.5);">🎯 ${accPct}%</span>
          <span class="nb-res-pill" style="color:#6ee7b7;border-color:rgba(52,211,153,0.55);background:rgba(16,185,129,0.22);">💎 +${res.gemsEarned}</span>
        </div>
        <div class="nb-stat-grid" style="grid-template-columns:repeat(5,1fr);gap:4px;">
          <div class="nb-stat-box" style="border-color:rgba(56,189,248,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#38bdf8;">${res.perfects}</div><div class="nb-stat-lbl">PERF</div></div>
          <div class="nb-stat-box" style="border-color:rgba(244,114,182,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#f472b6;">${res.greats}</div><div class="nb-stat-lbl">GREAT</div></div>
          <div class="nb-stat-box" style="border-color:rgba(52,211,153,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#34d399;">${res.goods}</div><div class="nb-stat-lbl">GOOD</div></div>
          <div class="nb-stat-box" style="border-color:rgba(192,132,252,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#c084fc;">${res.bads}</div><div class="nb-stat-lbl">BAD</div></div>
          <div class="nb-stat-box" style="border-color:rgba(251,113,133,0.35);"><div class="nb-stat-num" style="font-size:15px;color:#fb7185;">${res.misses}</div><div class="nb-stat-lbl">MISS</div></div>
        </div>
        <div style="display:grid;grid-template-columns:${nextTrack && res.cleared ? '0.9fr 0.9fr 1.4fr' : '1fr 1.5fr'};gap:6px;margin-top:2px;">
          <button class="nb-btn nb-sec-btn" id="nb-res-lobby" style="padding:12px 4px;font-size:12px;">${pick('로비로', 'Lobby', 'ロビー')}</button>
          <button class="nb-btn nb-sec-btn" id="nb-res-retry" style="padding:12px 4px;font-size:12px;border-color:rgba(56,189,248,0.55);color:#bae6fd;">↻ ${pick('다시', 'Retry', 'リトライ')}</button>
          ${
            nextTrack && res.cleared
              ? `<button class="nb-btn nb-play-btn" id="nb-res-next" style="font-size:13px;padding:12px 6px;letter-spacing:0;">▶ ${pick('다음 곡', 'Next Song', '次の曲')}</button>`
              : ''
          }
        </div>
      </div>
    `;
    // Joyful fast count-up score animation (0 -> final score in 550ms!)
    const scoreRollEl = this.resultEl.querySelector<HTMLElement>('#nb-res-score-roll')!;
    const rollStart = performance.now();
    const tickRoll = (now: number) => {
      const t = Math.min(1, (now - rollStart) / 550);
      const eased = 1 - Math.pow(1 - t, 3);
      scoreRollEl.textContent = Math.round(res.score * eased).toLocaleString();
      if (t < 1) requestAnimationFrame(tickRoll);
    };
    requestAnimationFrame(tickRoll);

    this.resultEl.querySelector('#nb-res-lobby')!.addEventListener('click', () => this.cb.onReturnLobby());
    this.resultEl.querySelector('#nb-res-retry')!.addEventListener('click', () => this.cb.onPlayAgain());
    this.resultEl.querySelector('#nb-res-next')?.addEventListener('click', () => {
      if (nextTrack) {
        this.selectedTrackId = nextTrack.id;
        this.cb.onStartPlay(nextTrack.id, this.selectedMode);
      }
    });
  }
}
