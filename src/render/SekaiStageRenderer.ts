import type { NoteSkinId, StageDecorId } from '../config/gameConfig';
import type { SekaiJudgeGrade, SekaiNote } from '../gameplay/SekaiChart';

interface HitBurst {
  lane: 0 | 1 | 2;
  color: string;
  life: number;
  maxLife: number;
  isCritical: boolean;
  isFlick: boolean;
  scoreText: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface SekaiRenderState {
  songTimeSec: number;
  notes: readonly SekaiNote[];
  heldLanes: readonly [boolean, boolean, boolean];
  noteSpeed: number; // 6.0 ~ 12.0 (default 9.5)
  feverActive: boolean;
  combo: number;
  isAP: boolean;
  isFC: boolean;
  themeColorHex: number;
  noteSkin: NoteSkinId;
  accentHex: number;
  secondaryHex: number;
  equippedDecors: readonly StageDecorId[];
  isLobby: boolean;
}

function hexToCss(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}

/**
 * High-FPS 3D-Perspective Project SEKAI Homage Stage Renderer (Strict 9:16 Portrait, 3-Finger Lanes)
 */
export class SekaiStageRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 390;
  private height = 844;
  private dpr = 1;
  private readonly bursts: HitBurst[] = [];
  private readonly sparks: SparkParticle[] = [];
  private readonly laneFlash = [0, 0, 0];
  private beatPulse = 0;
  private cachedBgNormal: CanvasGradient | null = null;
  private cachedBgFever: CanvasGradient | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!c) throw new Error('2D Canvas not supported');
    this.ctx = c;
    this.resize();
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    this.width = parent ? parent.clientWidth : window.innerWidth;
    this.height = parent ? parent.clientHeight : window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Pre-cache background gradients so zero gradient allocations happen per frame
    const gNorm = this.ctx.createLinearGradient(0, 0, 0, this.height);
    gNorm.addColorStop(0, '#050712');
    gNorm.addColorStop(0.5, '#090c1e');
    gNorm.addColorStop(1, '#03040a');
    this.cachedBgNormal = gNorm;

    const gFev = this.ctx.createLinearGradient(0, 0, 0, this.height);
    gFev.addColorStop(0, '#050712');
    gFev.addColorStop(0.5, '#140c29');
    gFev.addColorStop(1, '#03040a');
    this.cachedBgFever = gFev;
  }

  triggerHit(lane: 0 | 1 | 2, grade: SekaiJudgeGrade, isCritical: boolean, isFlick: boolean, scoreDelta = 0): void {
    const color =
      grade === 'MISS' || grade === 'BAD'
        ? '#fb7185'
        : isCritical
          ? '#fde047'
          : isFlick
            ? '#f472b6'
            : grade === 'PERFECT'
              ? '#38bdf8'
              : grade === 'GREAT'
                ? '#c084fc'
                : '#34d399';
    this.laneFlash[lane] = 1.0;
    this.beatPulse = Math.min(1, this.beatPulse + (grade === 'PERFECT' ? 0.55 : 0.25));
    this.bursts.push({
      lane,
      color,
      life: 0.34,
      maxLife: 0.34,
      isCritical,
      isFlick,
      scoreText: scoreDelta > 0 ? `+${scoreDelta}` : '',
    });

    // Spawn side pyro sparks (only rendered if spark_fountains decor is equipped)
    if (grade === 'PERFECT' || isCritical) {
      const yBase = this.height * 0.81;
      for (const sx of [this.width * 0.08, this.width * 0.92]) {
        for (let k = 0; k < (isCritical ? 5 : 2); k++) {
          this.sparks.push({
            x: sx + (Math.random() - 0.5) * 12,
            y: yBase,
            vx: (sx < this.width * 0.5 ? 1 : -1) * (15 + Math.random() * 35),
            vy: -(160 + Math.random() * 140),
            life: 0.55 + Math.random() * 0.25,
            maxLife: 0.8,
            color: isCritical ? '#fde047' : '#f472b6',
          });
        }
      }
      if (this.sparks.length > 60) this.sparks.splice(0, this.sparks.length - 60);
    }
  }

  /** Perspective projection: depth=0 at judgment line, depth=1 at horizon */
  private projectDepth(depth: number): { y: number; halfW: number; scale: number } {
    const w = this.width;
    const h = this.height;
    const yHorizon = h * 0.14;
    const yJudge = h * 0.81;
    const halfTop = w * 0.15;
    const halfJudge = w * 0.44;

    // Authentic 3D perspective curve (smooth acceleration toward judgment line)
    const persp = 1 / (1 + Math.max(-0.22, depth) * 2.55);
    const perspAtHorizon = 1 / (1 + 2.55);
    const norm = (persp - perspAtHorizon) / (1 - perspAtHorizon); // 1 at judge, 0 at horizon

    const y = yHorizon + (yJudge - yHorizon) * norm;
    const halfW = halfTop + (halfJudge - halfTop) * norm;
    const scale = 0.28 + 0.72 * Math.max(0.05, norm);
    return { y, halfW, scale };
  }

  private laneSpanAt(depth: number, lane: 0 | 1 | 2): { x0: number; x1: number; cx: number; y: number; scale: number } {
    const p = this.projectDepth(depth);
    const cxAll = this.width * 0.5;
    const laneW = (p.halfW * 2) / 3;
    const x0 = cxAll - p.halfW + lane * laneW;
    const x1 = x0 + laneW;
    return { x0, x1, cx: (x0 + x1) * 0.5, y: p.y, scale: p.scale };
  }

  renderFrame(dtSec: number, st: SekaiRenderState): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const nowSec = performance.now() * 0.001;

    this.beatPulse = Math.max(0, this.beatPulse - dtSec * 3.8);
    for (let i = 0; i < 3; i++) {
      this.laneFlash[i] = Math.max(0, this.laneFlash[i] - dtSec * 5.2);
    }

    // 1. Minimalist Clean Dark Stage Background (pre-cached gradient, zero per-frame alloc!)
    const accentCss = hexToCss(st.themeColorHex || st.accentHex);
    const secCss = hexToCss(st.secondaryHex);
    ctx.fillStyle = (st.feverActive ? this.cachedBgFever : this.cachedBgNormal) || '#050712';
    ctx.fillRect(0, 0, w, h);

    // Optional Monetizable Stage Decors (only rendered if purchased & placed by the player!)
    const hasDecor = (id: StageDecorId) => st.equippedDecors.includes(id);

    // [Decor 1] 💡 Club Moving Spotlights
    if (hasDecor('club_spotlights')) {
      ctx.save();
      const angleL = -0.35 + Math.sin(nowSec * 1.6) * 0.32;
      const angleR = 0.35 - Math.sin(nowSec * 1.45 + 1.1) * 0.32;
      const drawBeam = (ox: number, ang: number, col: string) => {
        ctx.save();
        ctx.translate(ox, 0);
        ctx.rotate(ang);
        const grad = ctx.createLinearGradient(0, 0, 0, h * 0.85);
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.22 + this.beatPulse * 0.16;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-10, 0);
        ctx.lineTo(10, 0);
        ctx.lineTo(95, h * 0.85);
        ctx.lineTo(-95, h * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawBeam(w * 0.12, angleL, st.feverActive ? '#fde047' : accentCss);
      drawBeam(w * 0.88, angleR, secCss);
      ctx.restore();
    }

    // [Decor 2] ⚡ Cyber Laser Scanner Grid
    if (hasDecor('laser_grid')) {
      ctx.save();
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.35 + this.beatPulse * 0.3;
      for (let i = 0; i < 4; i++) {
        const sweep = Math.sin(nowSec * 2.2 + i * 0.9) * w * 0.42;
        ctx.strokeStyle = i % 2 === 0 ? accentCss : secCss;
        ctx.beginPath();
        ctx.moveTo(w * 0.08, h * 0.08);
        ctx.lineTo(w * 0.5 + sweep, h * 0.72);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(w * 0.92, h * 0.08);
        ctx.lineTo(w * 0.5 - sweep, h * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    }

    // [Decor 3] 📊 Dual Side Neon Equalizer Bars
    if (hasDecor('side_equalizer')) {
      ctx.save();
      for (let i = 0; i < 10; i++) {
        const yBar = h * 0.22 + i * 24;
        const wave = 0.3 + 0.7 * Math.abs(Math.sin(nowSec * 4.5 + i * 0.65));
        const barW = (6 + wave * 18 + this.beatPulse * 14) * (st.feverActive ? 1.3 : 1);
        ctx.fillStyle = st.feverActive ? '#fde047' : i % 2 === 0 ? accentCss : secCss;
        ctx.globalAlpha = 0.32 + this.beatPulse * 0.25;
        ctx.fillRect(4, yBar, barW, 9);
        ctx.fillRect(w - 4 - barW, yBar, barW, 9);
      }
      ctx.restore();
    }

    // [Decor 4] 🔊 Dual Bass Woofer Speakers (thumping left & right speaker cabinets!)
    if (hasDecor('woofer_speaker')) {
      ctx.save();
      const thump = 1 + this.beatPulse * 0.16;
      const cabW = Math.max(34, w * 0.11);
      const cabH = 128;
      const cabY = h * 0.52;
      const drawWoofer = (x: number) => {
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = st.feverActive ? '#facc15' : accentCss;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(x, cabY, cabW, cabH, 8);
        ctx.fill();
        ctx.stroke();
        for (const cy of [cabY + 34, cabY + 90]) {
          const rOuter = cabW * 0.38 * thump;
          const rInner = cabW * 0.16 * thump;
          ctx.beginPath();
          ctx.arc(x + cabW * 0.5, cy, rOuter, 0, Math.PI * 2);
          ctx.fillStyle = '#1e293b';
          ctx.fill();
          ctx.strokeStyle = st.feverActive ? '#fde047' : accentCss;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x + cabW * 0.5, cy, rInner, 0, Math.PI * 2);
          ctx.fillStyle = st.feverActive ? '#fde047' : secCss;
          ctx.fill();
        }
      };
      drawWoofer(4);
      drawWoofer(w - cabW - 4);
      ctx.restore();
    }

    // [Decor 5] 🎆 Concert Pyro Spark Fountains
    if (hasDecor('spark_fountains')) {
      ctx.save();
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const spk = this.sparks[i];
        spk.life -= dtSec;
        if (spk.life <= 0) {
          this.sparks.splice(i, 1);
          continue;
        }
        spk.vy += 320 * dtSec;
        spk.x += spk.vx * dtSec;
        spk.y += spk.vy * dtSec;
        ctx.globalAlpha = Math.max(0, spk.life / spk.maxLife);
        ctx.fillStyle = spk.color;
        ctx.beginPath();
        ctx.arc(spk.x, spk.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (this.sparks.length > 0) {
      this.sparks.length = 0;
    }

    // [Decor 6] ✨ Hyperspace Warp Starfield
    if (hasDecor('star_warp')) {
      ctx.save();
      const ox = w * 0.5;
      const oy = h * 0.14;
      ctx.strokeStyle = st.feverActive ? '#fde047' : '#bae6fd';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2 + 0.13;
        const prog = (nowSec * (0.9 + (i % 4) * 0.25) + i * 0.37) % 1;
        const r0 = 18 + prog * prog * w * 0.85;
        const r1 = r0 + 12 + prog * 28 + this.beatPulse * 14;
        ctx.globalAlpha = Math.sin(prog * Math.PI) * 0.55;
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(ang) * r0, oy + Math.sin(ang) * r0);
        ctx.lineTo(ox + Math.cos(ang) * r1, oy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // [Decor 7] 🪐 3D Holographic Orbit Rings behind Horizon
    if (hasDecor('floating_rings')) {
      ctx.save();
      ctx.translate(w * 0.5, h * 0.15);
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        ctx.save();
        ctx.rotate(nowSec * (rIdx === 0 ? 0.55 : -0.75));
        const rad = (rIdx === 0 ? 52 : 76) * (1 + this.beatPulse * 0.1);
        ctx.strokeStyle = rIdx === 0 ? accentCss : secCss;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rad, rad * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // [Decor 8] 🎉 Concert Crowd Glowstick Wave (Project SEKAI Live signature!)
    if (hasDecor('crowd_glowsticks')) {
      ctx.save();
      const stickCols = [accentCss, secCss, '#fde047', '#34d399', '#f472b6'];
      for (let side = 0; side < 2; side++) {
        for (let k = 0; k < 4; k++) {
          const bx = side === 0 ? 12 + k * 11 : w - 12 - k * 11;
          const by = h * 0.94 - (k % 2) * 8;
          const sway = Math.sin(nowSec * 6.5 + k * 0.9 + side * 1.4) * 0.45;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(sway);
          ctx.strokeStyle = stickCols[(k + side * 2) % stickCols.length];
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.72 + this.beatPulse * 0.25;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, -24 - this.beatPulse * 8);
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // 2. 3D Perspective Trapezoid Highway (3 Wide Portrait Lanes)
    const pTop = this.projectDepth(1.0);
    const pJudge = this.projectDepth(0.0);
    const pBot = this.projectDepth(-0.14);
    const cx = w * 0.5;

    // Dark semi-transparent highway floor for razor-sharp note readability
    ctx.beginPath();
    ctx.moveTo(cx - pTop.halfW, pTop.y);
    ctx.lineTo(cx + pTop.halfW, pTop.y);
    ctx.lineTo(cx + pBot.halfW, pBot.y);
    ctx.lineTo(cx - pBot.halfW, pBot.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8, 12, 30, 0.88)';
    ctx.fill();

    // Touch-reactive lane press beams (only light up when touching that lane!)
    for (let lane = 0 as 0 | 1 | 2; lane < 3; lane = (lane + 1) as 0 | 1 | 2) {
      const held = !st.isLobby && st.heldLanes[lane];
      const flash = this.laneFlash[lane];
      const strength = Math.max(held ? 0.24 : 0, flash * 0.34);
      if (strength > 0.01) {
        const topSpan = this.laneSpanAt(1.0, lane);
        const botSpan = this.laneSpanAt(-0.14, lane);
        const laneGrad = ctx.createLinearGradient(0, pTop.y, 0, pBot.y);
        laneGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        laneGrad.addColorStop(0.65, `rgba(56, 189, 248, ${(strength * 0.7).toFixed(3)})`);
        laneGrad.addColorStop(1, `rgba(125, 211, 252, ${strength.toFixed(3)})`);
        ctx.beginPath();
        ctx.moveTo(topSpan.x0, topSpan.y);
        ctx.lineTo(topSpan.x1, topSpan.y);
        ctx.lineTo(botSpan.x1, botSpan.y);
        ctx.lineTo(botSpan.x0, botSpan.y);
        ctx.closePath();
        ctx.fillStyle = laneGrad;
        ctx.fill();
      }
    }

    // Perspective lane border & divider lines
    for (let i = 0; i <= 3; i++) {
      const ratio = i / 3;
      const xTop = cx - pTop.halfW + pTop.halfW * 2 * ratio;
      const xBot = cx - pBot.halfW + pBot.halfW * 2 * ratio;
      ctx.beginPath();
      ctx.moveTo(xTop, pTop.y);
      ctx.lineTo(xBot, pBot.y);
      const isOuter = i === 0 || i === 3;
      ctx.strokeStyle = isOuter
        ? st.feverActive
          ? 'rgba(250, 204, 21, 0.85)'
          : 'rgba(56, 189, 248, 0.82)'
        : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = isOuter ? 2.5 : 1.25;
      ctx.stroke();
    }

    // Subtle scrolling beat grid lines on the highway
    const scrollPhase = (st.isLobby ? nowSec * 1.4 : st.songTimeSec * 2.0) % 1;
    for (let k = 0; k < 6; k++) {
      const d = (k + (1 - scrollPhase)) / 6;
      if (d < 0 || d > 1) continue;
      const pg = this.projectDepth(d);
      ctx.beginPath();
      ctx.moveTo(cx - pg.halfW, pg.y);
      ctx.lineTo(cx + pg.halfW, pg.y);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 3. Crisp Glowing Judgment Line (Project SEKAI signature bar!)
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.fillRect(cx - pJudge.halfW, pJudge.y - 6, pJudge.halfW * 2, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - pJudge.halfW, pJudge.y - 2, pJudge.halfW * 2, 4);
    ctx.restore();

    // Ergonomic 3-finger touch zone labels (검지 · 중지 · 약지 / PC: J · K · L)
    if (!st.isLobby) {
      const labels = ['검지 · J', '중지 · K', '약지 · L'];
      ctx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      for (let lane = 0 as 0 | 1 | 2; lane < 3; lane = (lane + 1) as 0 | 1 | 2) {
        const sp = this.laneSpanAt(-0.08, lane);
        // Subtle ergonomic finger rest pad indicator (Middle finger slightly higher arc!)
        const arcOffset = lane === 1 ? -4 : 3;
        ctx.fillStyle = st.heldLanes[lane] ? 'rgba(56, 189, 248, 0.25)' : 'rgba(15, 23, 42, 0.55)';
        ctx.strokeStyle = st.heldLanes[lane] ? '#7dd3fc' : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(sp.x0 + 8, sp.y - 2 + arcOffset, sp.x1 - sp.x0 - 16, 28, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = st.heldLanes[lane] ? '#ffffff' : 'rgba(203, 213, 225, 0.72)';
        ctx.fillText(labels[lane], sp.cx, sp.y + 16 + arcOffset);
      }
    }

    // 4. Big Crisp SEKAI-Style Center COMBO Counter (fixed font size + transform scale -> zero Skia glyph re-raster!)
    if (!st.isLobby && st.combo >= 2) {
      ctx.save();
      ctx.translate(cx, h * 0.30);
      const pulseScale = 1 + this.beatPulse * 0.1;
      ctx.scale(pulseScale, pulseScale);
      ctx.textAlign = 'center';
      ctx.fillStyle = st.isAP
        ? '#fde047'
        : st.isFC
          ? '#f472b6'
          : st.feverActive
            ? 'rgba(250, 204, 21, 0.92)'
            : 'rgba(224, 242, 254, 0.88)';
      ctx.font = '900 46px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(String(st.combo), 0, 0);
      ctx.fillStyle = st.isAP ? '#fde047' : st.isFC ? '#f472b6' : 'rgba(148, 163, 184, 0.85)';
      ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(st.isAP ? '★ AP COMBO' : st.isFC ? '✦ FC COMBO' : 'COMBO', 0, 16);
      ctx.restore();
    }

    // 5. Render Notes (Approach window based on Note Speed: 6.0 ~ 12.0)
    if (!st.isLobby && st.notes.length > 0) {
      // approachSec: at speed 9.5 -> ~0.72s visible flight time; speed 6.0 -> 1.15s; speed 12.0 -> 0.52s
      const approachSec = Math.max(0.45, Math.min(1.25, 6.8 / Math.max(5.5, st.noteSpeed)));

      // Pass A: Emerald Translucent HOLD Ribbons
      for (const n of st.notes) {
        if (n.kind !== 'HOLD' || n.missed || n.holdCompleted) continue;
        const tStart = n.holding ? Math.max(n.timeSec, st.songTimeSec) : n.timeSec;
        const tEnd = n.endTimeSec;
        const dStart = (tStart - st.songTimeSec) / approachSec;
        const dEnd = (tEnd - st.songTimeSec) / approachSec;
        if (dEnd < -0.1 || dStart > 1.05) continue;

        const cStart = Math.max(-0.08, Math.min(1.0, dStart));
        const cEnd = Math.max(-0.08, Math.min(1.0, dEnd));
        const sA = this.laneSpanAt(cStart, n.lane);
        const sB = this.laneSpanAt(cEnd, n.lane);
        const padA = (sA.x1 - sA.x0) * 0.14;
        const padB = (sB.x1 - sB.x0) * 0.14;

        ctx.beginPath();
        ctx.moveTo(sB.x0 + padB, sB.y);
        ctx.lineTo(sB.x1 - padB, sB.y);
        ctx.lineTo(sA.x1 - padA, sA.y);
        ctx.lineTo(sA.x0 + padA, sA.y);
        ctx.closePath();
        ctx.fillStyle = n.holding ? 'rgba(52, 211, 153, 0.72)' : 'rgba(16, 185, 129, 0.45)';
        ctx.fill();
        ctx.strokeStyle = n.holding ? '#a7f3d0' : '#34d399';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw Hold end cap
        if (dEnd <= 1.0 && dEnd >= -0.06) {
          this.drawNoteBar(ctx, sB.x0, sB.x1, sB.y, sB.scale, '#34d399', '#d1fae5', false, st.noteSkin, nowSec);
        }
      }

      // Pass B: Zero-allocation Simultaneous 2-3 Finger Chord White Connector Bars
      // (notes are sorted by timeSec, so chord notes are adjacent!)
      for (let i = 0; i < st.notes.length - 1; i++) {
        const a = st.notes[i];
        if (a.hit || a.missed || a.chordCount < 2) continue;
        const d = (a.timeSec - st.songTimeSec) / approachSec;
        if (d < -0.1) continue;
        if (d > 1.0) break;

        let minLane = a.lane;
        let maxLane = a.lane;
        let j = i + 1;
        while (j < st.notes.length && Math.abs(st.notes[j].timeSec - a.timeSec) < 0.002) {
          const b = st.notes[j];
          if (!b.hit && !b.missed) {
            if (b.lane < minLane) minLane = b.lane;
            if (b.lane > maxLane) maxLane = b.lane;
          }
          j++;
        }
        if (maxLane > minLane) {
          const sL = this.laneSpanAt(d, minLane);
          const sR = this.laneSpanAt(d, maxLane);
          ctx.beginPath();
          ctx.moveTo(sL.cx, sL.y);
          ctx.lineTo(sR.cx, sR.y);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.lineWidth = Math.max(2, 3.5 * sL.scale);
          ctx.stroke();
        }
        i = j - 1;
      }

      // Pass C: Individual Crisp Beveled Notes (Tap / Critical Gold / Pink Flick / Hold Head)
      for (const n of st.notes) {
        if (n.hit || n.missed) continue;
        const d = (n.timeSec - st.songTimeSec) / approachSec;
        if (d < -0.12 || d > 1.0) continue;
        const sp = this.laneSpanAt(d, n.lane);
        if (n.kind === 'CRITICAL') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#facc15', '#fef9c3', false, st.noteSkin, nowSec);
        } else if (n.kind === 'FLICK') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#fb7185', '#ffe4e6', true, st.noteSkin, nowSec);
        } else if (n.kind === 'HOLD') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#10b981', '#d1fae5', false, st.noteSkin, nowSec);
        } else {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#38bdf8', '#e0f2fe', false, st.noteSkin, nowSec);
        }
      }
    }

    // 6. Crisp Hit Bursts right on the Judgment Line (never obscure upper lanes!)
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dtSec;
      if (b.life <= 0) {
        this.bursts.splice(i, 1);
        continue;
      }
      const p = 1 - b.life / b.maxLife;
      const alpha = b.life / b.maxLife;
      const sp = this.laneSpanAt(0, b.lane);
      const r = 18 + p * (b.isCritical ? 46 : 34);
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;
      ctx.beginPath();
      ctx.ellipse(sp.cx, sp.y, r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.isCritical ? 4 : 3;
      ctx.stroke();

      // Floating crisp +SCORE popup rising cleanly from the struck lane!
      if (b.scoreText) {
        ctx.textAlign = 'center';
        ctx.font = `900 ${b.isCritical ? 15 : 13}px -apple-system, BlinkMacSystemFont, sans-serif`;
        ctx.fillStyle = b.color;
        ctx.fillText(b.scoreText, sp.cx, sp.y - 18 - p * 36);
      }
      ctx.restore();
    }
  }

  private drawNoteBar(
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    y: number,
    scale: number,
    mainColor: string,
    coreColor: string,
    isFlick: boolean,
    noteSkin: NoteSkinId,
    nowSec: number
  ): void {
    const pad = (x1 - x0) * 0.08;
    const nx = x0 + pad;
    const nw = Math.max(10, x1 - x0 - pad * 2);
    const nh = Math.max(6, 16 * scale);
    const ny = y - nh * 0.5;

    let fillCol = mainColor;
    if (noteSkin === 'holo_rainbow' && mainColor === '#38bdf8') {
      const hue = Math.round((nowSec * 140 + y * 0.4) % 360);
      fillCol = `hsl(${hue}, 92%, 62%)`;
    }

    if (noteSkin === 'cyber_blade') {
      // Sharp angled hexagonal plasma blade note!
      const tip = Math.min(10, nw * 0.16);
      ctx.beginPath();
      ctx.moveTo(nx + tip, ny);
      ctx.lineTo(nx + nw - tip, ny);
      ctx.lineTo(nx + nw, y);
      ctx.lineTo(nx + nw - tip, ny + nh);
      ctx.lineTo(nx + tip, ny + nh);
      ctx.lineTo(nx, y);
      ctx.closePath();
      ctx.fillStyle = fillCol;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, 1.8 * scale);
      ctx.stroke();
      ctx.fillStyle = coreColor;
      ctx.fillRect(nx + nw * 0.18, y - nh * 0.15, nw * 0.64, nh * 0.3);
    } else if (noteSkin === 'crystal_glass') {
      // Translucent faceted diamond-glass note with white specular glint!
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.fillStyle = fillCol;
      ctx.fillRect(nx, ny, nw, nh);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.2, 2.0 * scale);
      ctx.strokeRect(nx, ny, nw, nh);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(nx + 2, ny + 1, nw - 4, Math.max(2, nh * 0.28));
      ctx.restore();
    } else {
      // Classic Neon / Holo Rainbow fast GPU rect
      ctx.fillStyle = fillCol;
      ctx.fillRect(nx, ny, nw, nh);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, 1.6 * scale);
      ctx.strokeRect(nx, ny, nw, nh);
      ctx.fillStyle = coreColor;
      ctx.fillRect(nx + nw * 0.1, y - nh * 0.16, nw * 0.8, nh * 0.32);
    }

    // Floating crisp upward Flick Chevron Arrow (Project SEKAI signature!)
    if (isFlick) {
      const cx = (x0 + x1) * 0.5;
      const aw = Math.max(8, 16 * scale);
      const ah = Math.max(7, 13 * scale);
      const ay = ny - 5 * scale;
      ctx.beginPath();
      ctx.moveTo(cx - aw, ay);
      ctx.lineTo(cx, ay - ah);
      ctx.lineTo(cx + aw, ay);
      ctx.lineTo(cx, ay - ah * 0.45);
      ctx.closePath();
      ctx.fillStyle = '#fff1f2';
      ctx.fill();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
}
