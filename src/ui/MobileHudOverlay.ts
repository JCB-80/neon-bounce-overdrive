import {
  BALL_SKINS,
  BUILTIN_TRACKS,
  GAME_CONFIG,
  type GameModeId,
  type TrackSpec,
} from '../config/gameConfig';
import type { EventBus } from '../core/EventBus';
import type { GameStateId } from '../core/StateMachine';
import type { JudgeGrade } from '../gameplay/LandingJudge';
import type { OfflineStorage } from '../services/OfflineStorage';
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
  onClaimVoluntaryReward: () => void;
  onReviveFree: () => void;
  onReviveVoluntaryAd: () => void;
  onGiveUpToResult: () => void;
  onReturnLobby: () => void;
  onPlayAgain: () => void;
}

export class MobileHudOverlay {
  private selectedMode: GameModeId = 'STAGE_TOUR';
  private selectedTrackId: string = BUILTIN_TRACKS[0].id;
  private activeModal: 'NONE' | 'SKIN' | 'SETTINGS' | 'AUTH' | 'RANK' = 'NONE';
  private judgeTimer = 0;

  private lobbyEl!: HTMLDivElement;
  private ingameEl!: HTMLDivElement;
  private modalEl!: HTMLDivElement;
  private reviveEl!: HTMLDivElement;
  private resultEl!: HTMLDivElement;
  private fileInput!: HTMLInputElement;

  private scoreValEl!: HTMLElement;
  private comboValEl!: HTMLElement;
  private judgeEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private feverFillEl!: HTMLElement;
  private feverLabelEl!: HTMLElement;
  private ghostPillEl!: HTMLElement;
  private speedPillEl!: HTMLElement;
  private swipeHintEl!: HTMLElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly bus: EventBus,
    private readonly storage: OfflineStorage,
    private readonly auth: SocialAuthAdapter,
    private readonly cb: HudCallbacks
  ) {
    this.injectStyles();
    this.buildDom();
    this.bindBus();
    this.renderLobby();
  }

  private injectStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      .nb-layer { position: absolute; inset: 0; pointer-events: none; display: flex; flex-direction: column; }
      .nb-hidden { display: none !important; }
      .nb-btn { pointer-events: auto; cursor: pointer; border: none; font-family: inherit; transition: transform .12s, filter .12s; word-break: keep-all; }
      .nb-btn:active { transform: scale(0.95); }
      .nb-glass { background: rgba(10, 14, 34, 0.78); backdrop-filter: blur(14px); border: 1px solid rgba(56, 189, 248, 0.28); border-radius: 16px; }
      .nb-lobby { justify-content: space-between; padding: max(28px, env(safe-area-inset-top)) 14px max(18px, env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(6,8,20,0.72) 0%, rgba(6,8,20,0.32) 45%, rgba(6,8,20,0.92) 100%); }
      .nb-topbar { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .nb-brand { font-size: 18px; font-weight: 900; letter-spacing: 0.8px; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); -webkit-background-clip: text; color: transparent; }
      .nb-sub { font-size: 10px; color: #94a3b8; letter-spacing: 1.2px; font-weight: 700; }
      .nb-pills { display: flex; gap: 5px; align-items: center; flex-shrink: 0; }
      .nb-pill { pointer-events: auto; background: rgba(15,23,42,0.85); border: 1px solid rgba(148,163,184,0.3); color: #f8fafc; border-radius: 999px; padding: 6px 9px; font-size: 11px; font-weight: 700; white-space: nowrap; }
      .nb-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; }
      .nb-tab { padding: 8px 4px; border-radius: 12px; font-size: 11px; font-weight: 800; color: #94a3b8; background: rgba(15,23,42,0.72); border: 1px solid rgba(148,163,184,0.2); }
      .nb-tab.active { color: #0f172a; background: linear-gradient(135deg,#38bdf8,#818cf8); border-color: transparent; box-shadow: 0 0 18px rgba(56,189,248,0.45); }
      .nb-tracks { pointer-events: auto; flex: 1; overflow-y: auto; margin: 10px 0; display: flex; flex-direction: column; gap: 8px; padding-right: 2px; }
      .nb-track { display: flex; align-items: center; justify-content: space-between; padding: 11px 13px; border-radius: 14px; background: rgba(15,23,42,0.76); border: 1px solid rgba(148,163,184,0.22); text-align: left; color: #f8fafc; }
      .nb-track.selected { border-color: #38bdf8; background: rgba(14,116,144,0.34); box-shadow: 0 0 18px rgba(56,189,248,0.3); }
      .nb-track-title { font-size: 14px; font-weight: 800; }
      .nb-track-meta { font-size: 11px; color: #94a3b8; margin-top: 2px; }
      .nb-badge { font-size: 10px; font-weight: 900; padding: 3px 7px; border-radius: 999px; }
      .nb-badge.EASY { background: rgba(16,185,129,0.22); color: #34d399; }
      .nb-badge.NORMAL { background: rgba(56,189,248,0.22); color: #38bdf8; }
      .nb-badge.HARD { background: rgba(244,63,94,0.25); color: #fb7185; }
      .nb-mp3-btn { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 12px; border-radius: 14px; background: linear-gradient(135deg, rgba(236,72,153,0.25), rgba(56,189,248,0.25)); border: 1px dashed rgba(244,114,182,0.7); color: #fdf2f8; font-weight: 800; font-size: 13px; }
      .nb-cta-row { display: grid; grid-template-columns: 0.9fr 0.9fr 1.5fr; gap: 6px; }
      .nb-play-btn { padding: 14px 10px; border-radius: 16px; background: linear-gradient(135deg,#38bdf8,#a855f7); color: #fff; font-size: 16px; font-weight: 900; letter-spacing: 0.5px; box-shadow: 0 8px 28px rgba(56,189,248,0.45); }
      .nb-sec-btn { padding: 13px 6px; border-radius: 16px; background: rgba(30,41,59,0.88); color: #e2e8f0; border: 1px solid rgba(148,163,184,0.3); font-size: 12px; font-weight: 800; }
      .nb-reward-strip { margin-top: 8px; width: 100%; padding: 9px; border-radius: 12px; background: rgba(250,204,21,0.14); border: 1px solid rgba(250,204,21,0.45); color: #fde047; font-size: 11px; font-weight: 800; }
      /* In-game HUD */
      .nb-ingame { justify-content: space-between; padding: max(26px, env(safe-area-inset-top)) 14px max(20px, env(safe-area-inset-bottom)); }
      .nb-prog-bar { height: 5px; border-radius: 99px; background: rgba(255,255,255,0.14); overflow: hidden; margin-bottom: 10px; }
      .nb-prog-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); transition: width .08s linear; }
      .nb-hud-top { display: flex; justify-content: space-between; align-items: flex-start; }
      .nb-score { font-size: 32px; font-weight: 900; line-height: 1; text-shadow: 0 0 18px rgba(56,189,248,0.65); }
      .nb-combo { font-size: 13px; font-weight: 900; color: #facc15; margin-top: 4px; }
      .nb-fever-wrap { width: 140px; }
      .nb-fever-label { font-size: 10px; font-weight: 900; color: #38bdf8; text-align: right; margin-bottom: 4px; }
      .nb-fever-bar { height: 8px; border-radius: 99px; background: rgba(15,23,42,0.85); border: 1px solid rgba(56,189,248,0.45); overflow: hidden; }
      .nb-fever-fill { height: 100%; width: 0%; background: linear-gradient(90deg,#38bdf8,#f472b6,#facc15); }
      .nb-judge { align-self: center; font-size: 30px; font-weight: 900; letter-spacing: 2px; opacity: 0; transform: scale(0.75) translateY(8px); transition: transform .12s cubic-bezier(.22,1,.36,1), opacity .14s; text-shadow: 0 0 18px currentColor, 0 0 36px currentColor, 0 3px 10px rgba(0,0,0,0.9); pointer-events: none; }
      .nb-judge.show { opacity: 1; transform: scale(1.12) translateY(0); }
      .nb-mode-pills { display: flex; justify-content: center; gap: 8px; margin-top: 6px; }
      .nb-ghost-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(168,85,247,0.28); border: 1px solid rgba(192,132,252,0.55); color: #f3e8ff; }
      .nb-speed-pill { padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 900; background: rgba(250,204,21,0.22); border: 1px solid rgba(250,204,21,0.6); color: #fef08a; }
      .nb-swipe-hint { align-self: center; padding: 8px 16px; border-radius: 999px; background: rgba(15,23,42,0.65); border: 1px solid rgba(56,189,248,0.3); font-size: 11px; font-weight: 700; color: #bae6fd; margin-bottom: 22px; }
      /* Modal Backdrop */
      .nb-modal-bg { pointer-events: auto; background: rgba(2,6,23,0.82); backdrop-filter: blur(8px); align-items: center; justify-content: center; padding: 18px; z-index: 20; }
      .nb-card { width: 100%; max-width: 380px; padding: 18px; color: #f8fafc; display: flex; flex-direction: column; gap: 12px; }
      .nb-card h3 { font-size: 18px; font-weight: 900; }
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

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'audio/*,.mp3,.wav,.ogg,.m4a';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      if (f) {
        this.cb.onCustomAudioSelected(f, this.selectedMode);
        this.fileInput.value = '';
      }
    });
    this.root.appendChild(this.fileInput);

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
            <div class="nb-combo" id="nb-combo">COMBO 0</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="nb-fever-wrap">
              <div class="nb-fever-label" id="nb-fever-label">FEVER 0%</div>
              <div class="nb-fever-bar"><div class="nb-fever-fill" id="nb-fever-fill"></div></div>
            </div>
            <button class="nb-btn nb-pill" id="nb-exit-btn">✕</button>
          </div>
        </div>
        <div class="nb-mode-pills">
          <div class="nb-ghost-pill nb-hidden" id="nb-ghost-pill"></div>
          <div class="nb-speed-pill nb-hidden" id="nb-speed-pill"></div>
        </div>
      </div>
      <div class="nb-judge" id="nb-judge">PERFECT!</div>
      <div class="nb-swipe-hint" id="nb-swipe-hint">◀ 한 손 스와이프 · 시야 160px 확보 ▶</div>
    `;
    this.root.appendChild(this.ingameEl);

    this.scoreValEl = this.ingameEl.querySelector('#nb-score')!;
    this.comboValEl = this.ingameEl.querySelector('#nb-combo')!;
    this.judgeEl = this.ingameEl.querySelector('#nb-judge')!;
    this.progressFillEl = this.ingameEl.querySelector('#nb-prog-fill')!;
    this.feverFillEl = this.ingameEl.querySelector('#nb-fever-fill')!;
    this.feverLabelEl = this.ingameEl.querySelector('#nb-fever-label')!;
    this.ghostPillEl = this.ingameEl.querySelector('#nb-ghost-pill')!;
    this.speedPillEl = this.ingameEl.querySelector('#nb-speed-pill')!;
    this.swipeHintEl = this.ingameEl.querySelector('#nb-swipe-hint')!;
    this.ingameEl.querySelector('#nb-exit-btn')!.addEventListener('click', () => {
      this.cb.onReturnLobby();
    });

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.modalEl);

    this.reviveEl = document.createElement('div');
    this.reviveEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.reviveEl);

    this.resultEl = document.createElement('div');
    this.resultEl.className = 'nb-layer nb-modal-bg nb-hidden';
    this.root.appendChild(this.resultEl);
  }

  private bindBus(): void {
    this.bus.on('state:changed', ({ to }) => this.applyState(to));

    this.bus.on('hud:update', (u) => {
      this.scoreValEl.textContent = u.score.toLocaleString();
      this.comboValEl.textContent = u.combo > 1 ? `${u.combo} COMBO` : 'READY';
      this.progressFillEl.style.width = `${Math.min(100, Math.max(0, u.progress * 100)).toFixed(1)}%`;
      this.feverFillEl.style.width = `${Math.min(100, Math.max(0, u.feverGauge)).toFixed(0)}%`;
      this.feverLabelEl.textContent = u.feverActive ? '⚡ OVERDRIVE 2X!' : `FEVER ${Math.round(u.feverGauge)}%`;
      this.feverLabelEl.style.color = u.feverActive ? '#facc15' : '#38bdf8';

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

      if (u.progress > 0.08) {
        this.swipeHintEl.style.opacity = '0';
      } else {
        this.swipeHintEl.style.opacity = '1';
      }
    });

    this.bus.on('landing:judged', ({ grade, isSpring, isSplit }) => {
      const label =
        grade === 'PERFECT'
          ? isSpring
            ? '🚀 BOOST PERFECT!'
            : isSplit
              ? '✨ TWIN PERFECT!'
              : 'PERFECT!'
          : grade === 'GREAT'
            ? 'GREAT'
            : grade === 'SPARK_SAVE'
              ? '⚡ SPARK SAVE!'
              : 'MISS!';
      const color =
        grade === 'PERFECT'
          ? '#38bdf8'
          : grade === 'GREAT'
            ? '#a855f7'
            : grade === 'SPARK_SAVE'
              ? '#facc15'
              : '#fb7185';
      this.showJudgePopup(label, color);
    });

    this.bus.on('glitch:hit', () => {
      this.showJudgePopup('⚠️ GLITCH HIT!', '#fb7185');
    });

    this.bus.on('run:miss', ({ canFreeRevive }) => {
      this.renderRevivePrompt(canFreeRevive);
    });

    this.bus.on('run:complete', (res) => {
      this.renderResult(res);
    });
  }

  private showJudgePopup(text: string, color: string): void {
    this.judgeEl.textContent = text;
    this.judgeEl.style.color = color;
    this.judgeEl.classList.add('show');
    window.clearTimeout(this.judgeTimer);
    this.judgeTimer = window.setTimeout(() => {
      this.judgeEl.classList.remove('show');
    }, 420);
  }

  private applyState(state: GameStateId): void {
    this.lobbyEl.classList.toggle('nb-hidden', state !== 'LOBBY');
    this.ingameEl.classList.toggle('nb-hidden', state !== 'PLAYING' && state !== 'FEVER');
    this.reviveEl.classList.toggle('nb-hidden', state !== 'REVIVE_PROMPT');
    this.resultEl.classList.toggle('nb-hidden', state !== 'RESULT');
    if (state === 'LOBBY') {
      this.renderLobby();
    }
  }

  renderLobby(): void {
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();

    const modeTabs: Array<{ id: GameModeId; label: string }> = [
      { id: 'STAGE_TOUR', label: '🎵 스테이지 투어' },
      { id: 'GHOST_RACE', label: '👻 1v1 고스트' },
      { id: 'OVERDRIVE_ENDLESS', label: '⚡ 무한 오버드라이브' },
    ];

    const tracksHtml = BUILTIN_TRACKS.map((t: TrackSpec) => {
      const best = save.highScores[t.id] || 0;
      const sel = t.id === this.selectedTrackId ? 'selected' : '';
      return `
        <button class="nb-btn nb-track ${sel}" data-track="${t.id}">
          <div>
            <div class="nb-track-title">${t.title}</div>
            <div class="nb-track-meta">${t.genre} · ${t.bpm} BPM · 최고 ${best.toLocaleString()}</div>
          </div>
          <span class="nb-badge ${t.difficulty}">${t.difficulty}</span>
        </button>
      `;
    }).join('');

    this.lobbyEl.innerHTML = `
      <div>
        <div class="nb-topbar">
          <div>
            <div class="nb-brand">NEON BOUNCE</div>
            <div class="nb-sub">BEAT OVERDRIVE · ZERO FORCED ADS</div>
          </div>
          <div class="nb-pills">
            <button class="nb-btn nb-pill" id="nb-auth-btn">👤 ${profile.nickname.slice(0, 8)}</button>
            <span class="nb-pill">💎 ${save.gems}</span>
            <button class="nb-btn nb-pill" id="nb-settings-btn">⚙️</button>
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
      </div>

      <div class="nb-tracks">
        ${tracksHtml}
        <button class="nb-btn nb-mp3-btn" id="nb-mp3-btn">📂 내 MP3 / WAV 불러오기 (3-Band FFT 자동 채보)</button>
      </div>

      <div>
        <div class="nb-cta-row">
          <button class="nb-btn nb-sec-btn" id="nb-skin-btn">🚀 격납고</button>
          <button class="nb-btn nb-sec-btn" id="nb-rank-btn">🏆 랭킹</button>
          <button class="nb-btn nb-play-btn" id="nb-play-btn">▶ PLAY</button>
        </div>
        <button class="nb-btn nb-reward-strip" id="nb-reward-btn">🎁 선택형 무료 젬 +50 받기 (강제 전면광고 0%)</button>
      </div>
    `;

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
      this.cb.onStartPlay(this.selectedTrackId, this.selectedMode);
    });
    this.lobbyEl.querySelector('#nb-mp3-btn')!.addEventListener('click', () => {
      this.fileInput.click();
    });
    this.lobbyEl.querySelector('#nb-skin-btn')!.addEventListener('click', () => {
      this.openModal('SKIN');
    });
    this.lobbyEl.querySelector('#nb-settings-btn')!.addEventListener('click', () => {
      this.openModal('SETTINGS');
    });
    this.lobbyEl.querySelector('#nb-rank-btn')!.addEventListener('click', () => {
      this.openModal('RANK');
    });
    this.lobbyEl.querySelector('#nb-auth-btn')!.addEventListener('click', () => {
      this.openModal('AUTH');
    });
    this.lobbyEl.querySelector('#nb-reward-btn')!.addEventListener('click', () => {
      this.cb.onClaimVoluntaryReward();
      this.renderLobby();
    });
  }

  private openModal(type: 'SKIN' | 'SETTINGS' | 'AUTH' | 'RANK'): void {
    this.activeModal = type;
    this.modalEl.classList.remove('nb-hidden');
    if (type === 'SKIN') this.renderSkinModal();
    else if (type === 'SETTINGS') this.renderSettingsModal();
    else if (type === 'RANK') this.renderRankModal();
    else this.renderAuthModal();
  }

  private buildTrackLeaderboard(trackId: string, myScoreOverride?: number): {
    rows: Array<{ rank: number; name: string; score: number; isMe: boolean; tier: string }>;
    myRank: number;
  } {
    const tr = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    const save = this.storage.getSave();
    const profile = this.auth.getProfile();
    const myBest = Math.max(save.highScores[tr.id] || 0, myScoreOverride || 0);
    const scale = tr.difficulty === 'HARD' ? 1.55 : tr.difficulty === 'NORMAL' ? 1.2 : 1.0;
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

  private renderRankModal(): void {
    const tr = BUILTIN_TRACKS.find((t) => t.id === this.selectedTrackId) || BUILTIN_TRACKS[0];
    const { rows, myRank } = this.buildTrackLeaderboard(tr.id);
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🏆 곡별 랭킹 보드</h3>
          <span class="nb-badge ${tr.difficulty}">${tr.difficulty}</span>
        </div>
        <div style="font-size:12px;color:#94a3b8;">
          선택 곡: <strong style="color:#38bdf8;">${tr.title}</strong> · 내 순위: <strong style="color:#facc15;">#${myRank}위</strong>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;max-height:270px;overflow-y:auto;">
          ${rows
            .map(
              (r) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 10px;border-radius:10px;font-size:12px;background:${
                r.isMe ? 'rgba(56,189,248,0.24)' : 'rgba(30,41,59,0.65)'
              };border:1px solid ${r.isMe ? '#38bdf8' : 'rgba(148,163,184,0.16)'};">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong style="width:24px;color:${r.rank <= 3 ? '#facc15' : '#94a3b8'};">#${r.rank}</strong>
                  <span style="font-weight:${r.isMe ? '900' : '700'};color:${r.isMe ? '#fff' : '#cbd5e1'};">${r.name}</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span style="font-size:10px;font-weight:900;color:#a855f7;">${r.tier}</span>
                  <strong style="color:#38bdf8;">${r.score.toLocaleString()}</strong>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">닫기</button>
      </div>
    `;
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
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>🚀 사이버 기체 격납고</h3>
          <span class="nb-pill">💎 ${save.gems}</span>
        </div>
        <div class="nb-skin-grid">
          ${BALL_SKINS.map((sk) => {
            const owned = save.unlockedSkins.includes(sk.id);
            const eq = save.equippedSkin === sk.id;
            const hex = '#' + sk.color.toString(16).padStart(6, '0');
            return `
              <button class="nb-btn nb-skin-item ${eq ? 'equipped' : ''}" data-skin="${sk.id}" data-price="${sk.priceGems}">
                <div class="nb-swatch" style="background:${hex};color:${hex};"></div>
                <div style="font-size:13px;font-weight:800;">${sk.name}</div>
                <div style="font-size:11px;color:#94a3b8;margin-top:3px;">
                  ${eq ? '✅ 장착 중' : owned ? '장착하기' : `💎 ${sk.priceGems}`}
                </div>
              </button>
            `;
          }).join('')}
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">닫기</button>
      </div>
    `;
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
        <h3>⚙️ 싱크 보정 & 조작 설정</h3>
        <div class="nb-slider-row">
          <div style="display:flex;justify-content:space-between;">
            <span>🎧 블루투스 오디오 싱크</span>
            <strong id="nb-sync-val">${syncMs >= 0 ? '+' : ''}${syncMs} ms</strong>
          </div>
          <input type="range" id="nb-sync-range" min="-200" max="200" step="5" value="${syncMs}">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="nb-btn nb-sec-btn" id="nb-cal-start">🎵 4-Tap 비프 시작</button>
          <button class="nb-btn nb-play-btn" style="padding:10px;font-size:13px;" id="nb-cal-tap">👆 박자 맞춰 탭!</button>
        </div>
        <div id="nb-cal-msg" style="font-size:11px;color:#94a3b8;text-align:center;">비프음에 맞춰 4번 탭하면 자동 보정됩니다.</div>

        <div class="nb-slider-row" style="margin-top:4px;">
          <div style="display:flex;justify-content:space-between;">
            <span>👆 한 손 스와이프 감도</span>
            <strong id="nb-sens-val">${save.swipeSensitivity.toFixed(2)}x</strong>
          </div>
          <input type="range" id="nb-sens-range" min="${GAME_CONFIG.MIN_SWIPE_SENSITIVITY}" max="${GAME_CONFIG.MAX_SWIPE_SENSITIVITY}" step="0.05" value="${save.swipeSensitivity}">
        </div>
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">저장 후 닫기</button>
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
      sensVal.textContent = `${v.toFixed(2)}x`;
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

  private renderAuthModal(): void {
    const profile = this.auth.getProfile();
    const providers: Array<{ id: Exclude<SocialProvider, 'GUEST'>; label: string; bg: string; color: string }> = [
      { id: 'KAKAO', label: '카카오로 1초 연동', bg: '#FEE500', color: '#191919' },
      { id: 'NAVER', label: '네이버로 1초 연동', bg: '#03C75A', color: '#ffffff' },
      { id: 'GOOGLE', label: 'Google로 1초 연동', bg: '#ffffff', color: '#0f172a' },
      { id: 'APPLE', label: 'Apple로 1초 연동', bg: '#111827', color: '#ffffff' },
    ];
    this.modalEl.innerHTML = `
      <div class="nb-glass nb-card">
        <h3>👤 간편 계정 연동</h3>
        <div style="font-size:12px;color:#94a3b8;">
          현재: <strong style="color:#38bdf8;">${profile.nickname}</strong> (${profile.provider})<br/>
          비밀번호 입력 없이 게스트 즉시 플레이 및 소셜 1탭 백업을 지원합니다.
        </div>
        ${providers
          .map(
            (p) =>
              `<button class="nb-btn" data-prov="${p.id}" style="padding:12px;border-radius:12px;font-weight:800;font-size:13px;background:${p.bg};color:${p.color};">${p.label}</button>`
          )
          .join('')}
        <button class="nb-btn nb-sec-btn" id="nb-modal-close">닫기</button>
      </div>
    `;
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-prov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.auth.linkSocial(btn.dataset.prov as Exclude<SocialProvider, 'GUEST'>);
        this.closeModal();
      });
    });
    this.modalEl.querySelector('#nb-modal-close')!.addEventListener('click', () => this.closeModal());
  }

  private renderRevivePrompt(canFreeRevive: boolean): void {
    this.reviveEl.innerHTML = `
      <div class="nb-glass nb-card" style="text-align:center;">
        <h3>⚡ 타일 이탈! 이어서 도전할까요?</h3>
        <div style="font-size:12px;color:#94a3b8;">체크포인트에서 즉시 재개됩니다. 강제 광고는 절대 뜨지 않습니다.</div>
        ${
          canFreeRevive
            ? `<button class="nb-btn nb-play-btn" id="nb-revive-free">✨ 무료 체크포인트 부활 (1회 무료)</button>`
            : `<button class="nb-btn nb-play-btn" id="nb-revive-ad">🎬 선택형 리워드로 이어하기</button>`
        }
        <button class="nb-btn nb-sec-btn" id="nb-revive-stop">결과 보기</button>
      </div>
    `;
    const freeBtn = this.reviveEl.querySelector('#nb-revive-free');
    if (freeBtn) freeBtn.addEventListener('click', () => this.cb.onReviveFree());
    const adBtn = this.reviveEl.querySelector('#nb-revive-ad');
    if (adBtn) adBtn.addEventListener('click', () => this.cb.onReviveVoluntaryAd());
    this.reviveEl.querySelector('#nb-revive-stop')!.addEventListener('click', () => this.cb.onGiveUpToResult());
  }

  private renderResult(res: {
    trackId: string;
    cleared: boolean;
    score: number;
    maxCombo: number;
    perfects: number;
    greats: number;
    saves: number;
    gemsEarned: number;
    wonGhost: boolean | null;
  }): void {
    const { myRank } = this.buildTrackLeaderboard(res.trackId, res.score);
    const titleHtml = res.cleared
      ? `<h3 style="color:#38bdf8;">🎵 STAGE CLEAR!</h3>`
      : `<h3 style="color:#fb7185;">⚡ RUN ENDED (중도 종료)</h3>`;
    const ghostBanner =
      res.wonGhost === null
        ? ''
        : res.wonGhost
          ? `<div style="padding:8px;border-radius:10px;background:rgba(16,185,129,0.22);color:#34d399;font-weight:900;font-size:13px;">🏆 1v1 고스트 레이스 승리!</div>`
          : `<div style="padding:8px;border-radius:10px;background:rgba(244,63,94,0.2);color:#fb7185;font-weight:900;font-size:13px;">👻 고스트 라이벌에게 아쉽게 패배!</div>`;

    this.resultEl.innerHTML = `
      <div class="nb-glass nb-card" style="text-align:center;">
        ${titleHtml}
        ${ghostBanner}
        <div style="font-size:38px;font-weight:900;color:#38bdf8;">${res.score.toLocaleString()}</div>
        <div style="font-size:12px;color:#facc15;font-weight:800;">🏆 현재 랭킹 #${myRank}위 · MAX COMBO ${res.maxCombo} · 획득 💎 +${res.gemsEarned}</div>
        <div class="nb-stat-grid">
          <div class="nb-stat-box"><div class="nb-stat-num" style="color:#38bdf8;">${res.perfects}</div><div class="nb-stat-lbl">PERFECT</div></div>
          <div class="nb-stat-box"><div class="nb-stat-num" style="color:#a855f7;">${res.greats}</div><div class="nb-stat-lbl">GREAT</div></div>
          <div class="nb-stat-box"><div class="nb-stat-num" style="color:#facc15;">${res.saves}</div><div class="nb-stat-lbl">SPARK SAVE</div></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1.5fr;gap:8px;">
          <button class="nb-btn nb-sec-btn" id="nb-res-lobby">로비로</button>
          <button class="nb-btn nb-play-btn" id="nb-res-retry">↻ 다시 도전</button>
        </div>
      </div>
    `;
    this.resultEl.querySelector('#nb-res-lobby')!.addEventListener('click', () => this.cb.onReturnLobby());
    this.resultEl.querySelector('#nb-res-retry')!.addEventListener('click', () => this.cb.onPlayAgain());
  }
}
