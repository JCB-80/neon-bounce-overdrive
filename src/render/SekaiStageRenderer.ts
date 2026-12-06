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

interface SonicRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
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
  private readonly sonicRings: SonicRing[] = [];
  private readonly eqPeaks: number[] = Array(12).fill(0);
  private readonly laneFlash = [0, 0, 0];
  private beatPulse = 0;
  private cachedBgNormal: CanvasGradient | null = null;
  private cachedBgFever: CanvasGradient | null = null;
  private wooferCabSprite: HTMLCanvasElement | null = null;
  private wooferCabW = 58;
  private wooferCabH = 186;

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

    this.bakeWooferCabinetSprite();
  }

  /** Pre-renders high-detail 3D brushed-metal & carbon-kevlar concert subwoofer cabinet once per resize */
  private bakeWooferCabinetSprite(): void {
    const cabW = Math.round(Math.max(52, Math.min(72, this.width * 0.145)));
    const cabH = Math.round(Math.max(172, Math.min(228, this.height * 0.255)));
    this.wooferCabW = cabW;
    this.wooferCabH = cabH;

    const scale = 2;
    const off = document.createElement('canvas');
    off.width = cabW * scale;
    off.height = cabH * scale;
    const g = off.getContext('2d');
    if (!g) return;
    g.scale(scale, scale);

    // 1. Outer heavy-duty touring enclosure (3D beveled gunmetal chassis)
    const bodyGrad = g.createLinearGradient(0, 0, cabW, cabH);
    bodyGrad.addColorStop(0, '#273247');
    bodyGrad.addColorStop(0.18, '#111827');
    bodyGrad.addColorStop(0.82, '#070b14');
    bodyGrad.addColorStop(1, '#1e293b');
    g.fillStyle = bodyGrad;
    g.beginPath();
    g.roundRect(1, 1, cabW - 2, cabH - 2, 10);
    g.fill();

    // Specular aluminum top-left bevel + dark bottom-right rim
    g.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.roundRect(1.5, 1.5, cabW - 3, cabH - 3, 9.5);
    g.stroke();

    // 2. Recessed acoustic baffle plate with subtle carbon-weave micro-texture
    const pad = 5;
    const innerW = cabW - pad * 2;
    const innerH = cabH - pad * 2;
    const baffleGrad = g.createLinearGradient(pad, pad, pad + innerW, pad + innerH);
    baffleGrad.addColorStop(0, '#0b1120');
    baffleGrad.addColorStop(0.5, '#060913');
    baffleGrad.addColorStop(1, '#0f172a');
    g.fillStyle = baffleGrad;
    g.beginPath();
    g.roundRect(pad, pad, innerW, innerH, 6);
    g.fill();

    // Subtle carbon diagonal weave lines clipped inside baffle
    g.save();
    g.beginPath();
    g.roundRect(pad, pad, innerW, innerH, 6);
    g.clip();
    g.strokeStyle = 'rgba(148, 163, 184, 0.055)';
    g.lineWidth = 1;
    for (let d = -innerH; d < innerW + innerH; d += 5) {
      g.beginPath();
      g.moveTo(pad + d, pad);
      g.lineTo(pad + d - innerH * 0.4, pad + innerH);
      g.stroke();
    }
    g.restore();

    // Inner bevel shadow
    g.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(pad + 0.5, pad + 0.5, innerW - 1, innerH - 1, 5.5);
    g.stroke();

    // 3. Top VU Meter dark glass housing
    g.fillStyle = '#02040a';
    g.beginPath();
    g.roundRect(pad + 4, pad + 5, innerW - 8, 13, 3);
    g.fill();
    g.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    g.lineWidth = 0.8;
    g.stroke();

    // 4. Recessed aluminum driver mounting rings + hex bolts
    const cx = cabW * 0.5;
    const drivers = [
      { cy: cabH * 0.34, r: cabW * 0.31 }, // Upper Mid-Bass Driver
      { cy: cabH * 0.67, r: cabW * 0.38 }, // Lower 18" Heavy Subwoofer
    ];
    for (const drv of drivers) {
      // Deep housing cavity
      const cavGrad = g.createRadialGradient(cx, drv.cy, drv.r * 0.2, cx, drv.cy, drv.r + 3.5);
      cavGrad.addColorStop(0, '#020409');
      cavGrad.addColorStop(0.8, '#0b1220');
      cavGrad.addColorStop(1, '#334155');
      g.fillStyle = cavGrad;
      g.beginPath();
      g.arc(cx, drv.cy, drv.r + 3.5, 0, Math.PI * 2);
      g.fill();

      // Brushed metal mounting flange
      g.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(cx, drv.cy, drv.r + 2.4, 0, Math.PI * 2);
      g.stroke();

      // 4 titanium driver mounting screws
      for (let b = 0; b < 4; b++) {
        const ang = Math.PI * 0.25 + (b * Math.PI) / 2;
        const bx = cx + Math.cos(ang) * (drv.r + 2.2);
        const by = drv.cy + Math.sin(ang) * (drv.r + 2.2);
        g.fillStyle = '#64748b';
        g.beginPath();
        g.arc(bx, by, 1.4, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#e2e8f0';
        g.beginPath();
        g.arc(bx - 0.4, by - 0.4, 0.55, 0, Math.PI * 2);
        g.fill();
      }
    }

    // 5. Bottom Dual Acoustic Bass-Reflex Ports
    const portY = cabH - 14;
    for (const px of [cx - cabW * 0.19, cx + cabW * 0.19]) {
      const pGrad = g.createRadialGradient(px, portY, 1, px, portY, 5.5);
      pGrad.addColorStop(0, '#000000');
      pGrad.addColorStop(0.75, '#0a0f1d');
      pGrad.addColorStop(1, '#334155');
      g.fillStyle = pGrad;
      g.beginPath();
      g.arc(px, portY, 5.2, 0, Math.PI * 2);
      g.fill();
    }

    // 6. 4 Corner Heavy Touring Enclosure Bolts
    for (const bx of [5.5, cabW - 5.5]) {
      for (const by of [5.5, cabH - 5.5]) {
        g.fillStyle = '#475569';
        g.beginPath();
        g.arc(bx, by, 2.0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#cbd5e1';
        g.beginPath();
        g.arc(bx - 0.5, by - 0.5, 0.7, 0, Math.PI * 2);
        g.fill();
      }
    }

    this.wooferCabSprite = off;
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

      // Spawn expanding sonic bass shockwaves from both subwoofer cones
      const cabW = this.wooferCabW;
      const cabY = this.height * 0.48;
      const subY = cabY + this.wooferCabH * 0.67;
      for (const wx of [4 + cabW * 0.5, this.width - 4 - cabW * 0.5]) {
        this.sonicRings.push({
          x: wx,
          y: subY,
          r: cabW * 0.34,
          maxR: cabW * (isCritical ? 1.55 : 1.15),
          life: 0.38,
          maxLife: 0.38,
          color: isCritical ? '#fde047' : '#38bdf8',
        });
      }
      if (this.sonicRings.length > 14) this.sonicRings.splice(0, this.sonicRings.length - 14);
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
    const approachSec = Math.max(0.45, Math.min(1.25, 6.8 / Math.max(5.5, st.noteSpeed)));
    const nextLanes: [boolean, boolean, boolean] = [false, false, false];
    let nextTime = -1;
    if (!st.isLobby) {
      for (const note of st.notes) {
        if (note.hit || note.missed || note.timeSec < st.songTimeSec - 0.155) continue;
        if (nextTime < 0) nextTime = note.timeSec;
        if (Math.abs(note.timeSec - nextTime) >= 0.002) break;
        nextLanes[note.lane] = true;
      }
    }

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

    // [Decor 1] 💡 Pro Truss-Mounted Club Moving-Head Spotlights
    if (hasDecor('club_spotlights')) {
      ctx.save();
      // Overhead metallic stage truss bar
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, 10);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      for (let tx = 8; tx < w; tx += 18) {
        ctx.beginPath();
        ctx.moveTo(tx, 0);
        ctx.lineTo(tx + 9, 10);
        ctx.lineTo(tx + 18, 0);
        ctx.stroke();
      }

      const angleL = -0.34 + Math.sin(nowSec * 1.55) * 0.34;
      const angleR = 0.34 - Math.sin(nowSec * 1.42 + 1.15) * 0.34;
      const drawMovingHead = (ox: number, ang: number, col: string) => {
        ctx.save();
        ctx.translate(ox, 10);
        // Fixture mounting yoke
        ctx.fillStyle = '#334155';
        ctx.fillRect(-7, -2, 14, 6);

        ctx.rotate(ang);
        // Volumetric dual-layer additive light cone (soft wide haze + hot crisp inner core)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const beamH = h * 0.84;
        const outerGrad = ctx.createLinearGradient(0, 8, 0, beamH);
        outerGrad.addColorStop(0, col);
        outerGrad.addColorStop(0.55, col);
        outerGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.16 + this.beatPulse * 0.14;
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(-7, 8);
        ctx.lineTo(7, 8);
        ctx.lineTo(108, beamH);
        ctx.lineTo(-108, beamH);
        ctx.closePath();
        ctx.fill();

        const coreGrad = ctx.createLinearGradient(0, 8, 0, beamH * 0.78);
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.28, col);
        coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.24 + this.beatPulse * 0.22;
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(-3.5, 8);
        ctx.lineTo(3.5, 8);
        ctx.lineTo(34, beamH * 0.78);
        ctx.lineTo(-34, beamH * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Moving-head cylindrical lamp housing + glowing glass lens
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(-6.5, 0, 13, 11, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0, 11, 5.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawMovingHead(w * 0.14, angleL, st.feverActive ? '#fde047' : accentCss);
      drawMovingHead(w * 0.86, angleR, secCss);
      ctx.restore();
    }

    // [Decor 2] ⚡ Cyber Laser Scanner Grid (Overhead Emitter Pods + Additive Core Beams)
    if (hasDecor('laser_grid')) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const sweep = Math.sin(nowSec * 2.3 + i * 0.85) * w * 0.44;
        const col = st.feverActive ? '#fde047' : i % 2 === 0 ? accentCss : secCss;
        for (const [ox, tx] of [
          [w * 0.08, w * 0.5 + sweep],
          [w * 0.92, w * 0.5 - sweep],
        ]) {
          // Outer neon halo
          ctx.strokeStyle = col;
          ctx.lineWidth = 4.2;
          ctx.globalAlpha = 0.16 + this.beatPulse * 0.18;
          ctx.beginPath();
          ctx.moveTo(ox, h * 0.06);
          ctx.lineTo(tx, h * 0.75);
          ctx.stroke();
          // Razor white core
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.1;
          ctx.globalAlpha = 0.55 + this.beatPulse * 0.35;
          ctx.beginPath();
          ctx.moveTo(ox, h * 0.06);
          ctx.lineTo(tx, h * 0.75);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // [Decor 3] 📊 Studio Segmented LED Spectrum Equalizer with Floating Peak-Hold Caps
    if (hasDecor('side_equalizer')) {
      ctx.save();
      const segCount = 6;
      const segW = 4;
      const segGap = 2;
      for (let i = 0; i < 12; i++) {
        const yBar = h * 0.16 + i * 18;
        const rawWave = 0.25 + 0.75 * Math.abs(Math.sin(nowSec * 5.2 + i * 0.72));
        const level = Math.min(1, rawWave * 0.72 + this.beatPulse * 0.48);
        if (level > this.eqPeaks[i]) {
          this.eqPeaks[i] = level;
        } else {
          this.eqPeaks[i] = Math.max(0, this.eqPeaks[i] - dtSec * 0.65);
        }
        const litSegs = Math.max(1, Math.round(level * segCount));
        const peakSeg = Math.min(segCount - 1, Math.floor(this.eqPeaks[i] * segCount));

        for (let s = 0; s < segCount; s++) {
          const isLit = s < litSegs;
          const isPeak = s === peakSeg && this.eqPeaks[i] > 0.12;
          if (!isLit && !isPeak) continue;
          const tierCol =
            isPeak && !isLit
              ? '#ffffff'
              : st.feverActive
                ? '#fde047'
                : s >= 5
                  ? '#fb7185'
                  : s >= 3
                    ? secCss
                    : accentCss;
          ctx.fillStyle = tierCol;
          ctx.globalAlpha = isPeak && !isLit ? 0.85 : 0.72 + this.beatPulse * 0.24;
          const lx = 4 + s * (segW + segGap);
          const rx = w - 4 - (s + 1) * segW - s * segGap;
          ctx.fillRect(lx, yBar, segW, 10);
          ctx.fillRect(rx, yBar, segW, 10);
        }
      }
      ctx.restore();
    }

    // [Decor 4] 🔊 Pro Concert Dual Subwoofer Towers (3D Brushed Metal + Pumping Kevlar Cones + RGB Rings + Sonic Shockwaves)
    if (hasDecor('woofer_speaker')) {
      ctx.save();
      const cabW = this.wooferCabW;
      const cabH = this.wooferCabH;
      const cabY = h * 0.48;
      const thump = 1 + this.beatPulse * 0.19;
      const ringCol = st.feverActive ? '#fde047' : accentCss;
      const capCol = st.feverActive ? '#f59e0b' : secCss;

      const drawConcertWooferTower = (x: number, isRight: boolean) => {
        ctx.save();
        // Slight inward stage perspective tilt & bass vibration recoil
        const recoil = this.beatPulse * 2.2 * (isRight ? 1 : -1);
        ctx.translate(x + recoil, cabY);

        // Ambient rear stage neon wall-wash glow behind cabinet
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const washGrad = ctx.createRadialGradient(cabW * 0.5, cabH * 0.55, 8, cabW * 0.5, cabH * 0.55, cabW * 1.15);
        washGrad.addColorStop(0, ringCol);
        washGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.18 + this.beatPulse * 0.26;
        ctx.fillStyle = washGrad;
        ctx.fillRect(-cabW * 0.5, -18, cabW * 2, cabH + 36);
        ctx.restore();

        // 1. Blit pre-baked 3D metallic & carbon cabinet sprite
        if (this.wooferCabSprite) {
          ctx.drawImage(this.wooferCabSprite, 0, 0, cabW, cabH);
        }

        // 2. Inner-edge vertical RGB neon light strip
        const stripX = isRight ? 2.2 : cabW - 4.4;
        ctx.fillStyle = ringCol;
        ctx.globalAlpha = 0.72 + this.beatPulse * 0.28;
        ctx.fillRect(stripX, 14, 2.2, cabH - 28);
        ctx.globalAlpha = 1;

        // 3. Top 8-Segment Live VU Peak Meter LEDs
        const vuPadX = 11;
        const vuW = cabW - vuPadX * 2;
        const vuSegs = 8;
        const vuStep = vuW / vuSegs;
        const vuLevel = Math.min(1, 0.28 + Math.abs(Math.sin(nowSec * 9.5 + (isRight ? 0.6 : 0))) * 0.32 + this.beatPulse * 0.55);
        const vuLit = Math.round(vuLevel * vuSegs);
        for (let v = 0; v < vuSegs; v++) {
          ctx.fillStyle =
            v < vuLit
              ? v >= 6
                ? '#fb7185'
                : v >= 4
                  ? '#facc15'
                  : '#34d399'
              : 'rgba(51, 65, 85, 0.35)';
          ctx.fillRect(vuPadX + v * vuStep + 0.8, 12.5, vuStep - 1.8, 7);
        }

        // 4. Upper Mid-Bass + Lower 18" Subwoofer Animated 3D Cones
        const cxCab = cabW * 0.5;
        const drivers = [
          { cy: cabH * 0.34, baseR: cabW * 0.30, isSub: false },
          { cy: cabH * 0.67, baseR: cabW * 0.37, isSub: true },
        ];
        for (const drv of drivers) {
          const r = drv.baseR * (drv.isSub ? thump : 1 + this.beatPulse * 0.12);

          // Outer LED RGB halo ring around surround
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = drv.isSub ? ringCol : capCol;
          ctx.lineWidth = 2.6 + this.beatPulse * 1.8;
          ctx.globalAlpha = 0.52 + this.beatPulse * 0.45;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, drv.baseR + 1.4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // 3D Rubber Surround Ring (radial shaded torus)
          const surGrad = ctx.createRadialGradient(cxCab - r * 0.2, drv.cy - r * 0.2, r * 0.65, cxCab, drv.cy, r);
          surGrad.addColorStop(0, '#0f172a');
          surGrad.addColorStop(0.75, '#334155');
          surGrad.addColorStop(0.92, '#64748b');
          surGrad.addColorStop(1, '#090d16');
          ctx.fillStyle = surGrad;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, r, 0, Math.PI * 2);
          ctx.fill();

          // Kevlar / Carbon Cone Diaphragm (3D concave lighting)
          const coneR = r * 0.78;
          const coneGrad = ctx.createRadialGradient(cxCab - coneR * 0.28, drv.cy - coneR * 0.28, 1, cxCab, drv.cy, coneR);
          coneGrad.addColorStop(0, '#334155');
          coneGrad.addColorStop(0.45, '#111827');
          coneGrad.addColorStop(0.85, '#070b14');
          coneGrad.addColorStop(1, '#1e293b');
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, coneR, 0, Math.PI * 2);
          ctx.fill();

          // Concentric acoustic cone ribs
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, coneR * 0.72, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, coneR * 0.48, 0, Math.PI * 2);
          ctx.stroke();

          // Glossy Metallic / Neon Center Dust Cap
          const capR = r * 0.34;
          const capGrad = ctx.createRadialGradient(
            cxCab - capR * 0.35,
            drv.cy - capR * 0.35,
            0.5,
            cxCab,
            drv.cy,
            capR
          );
          capGrad.addColorStop(0, '#ffffff');
          capGrad.addColorStop(0.32, drv.isSub ? ringCol : capCol);
          capGrad.addColorStop(0.85, '#0f172a');
          capGrad.addColorStop(1, '#020617');
          ctx.fillStyle = capGrad;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, capR, 0, Math.PI * 2);
          ctx.fill();

          // Crisp glass specular arc on dust cap
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(cxCab, drv.cy, capR * 0.68, Math.PI * 1.12, Math.PI * 1.62);
          ctx.stroke();
        }

        // 5. Bottom Acoustic Bass-Reflex Port Inner Bass Glow
        const portY = cabH - 14;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = ringCol;
        ctx.globalAlpha = 0.25 + this.beatPulse * 0.65;
        for (const px of [cxCab - cabW * 0.19, cxCab + cabW * 0.19]) {
          ctx.beginPath();
          ctx.arc(px, portY, 3.2 + this.beatPulse * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        ctx.restore();
      };

      drawConcertWooferTower(3, false);
      drawConcertWooferTower(w - cabW - 3, true);

      // 6. Expanding Sonic Air-Pressure Shockwave Rings on heavy hits
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = this.sonicRings.length - 1; i >= 0; i--) {
        const sr = this.sonicRings[i];
        sr.life -= dtSec;
        if (sr.life <= 0) {
          this.sonicRings.splice(i, 1);
          continue;
        }
        const prog = 1 - sr.life / sr.maxLife;
        const curR = sr.r + (sr.maxR - sr.r) * prog;
        ctx.strokeStyle = st.feverActive ? '#fde047' : sr.color;
        ctx.lineWidth = Math.max(0.8, 3.2 * (1 - prog));
        ctx.globalAlpha = (1 - prog) * 0.55;
        ctx.beginPath();
        ctx.arc(sr.x, sr.y, curR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    } else if (this.sonicRings.length > 0) {
      this.sonicRings.length = 0;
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

    // [Decor 8] 🎉 Concert Crowd Glowstick Wave (Project SEKAI Live Penlights with Additive Glow Halo!)
    if (hasDecor('crowd_glowsticks')) {
      ctx.save();
      const stickCols = [accentCss, secCss, '#fde047', '#34d399', '#f472b6'];
      for (let side = 0; side < 2; side++) {
        for (let k = 0; k < 5; k++) {
          const bx = side === 0 ? 10 + k * 10 : w - 10 - k * 10;
          const by = h * 0.955 - (k % 2) * 7;
          const sway = Math.sin(nowSec * 6.8 + k * 0.85 + side * 1.4) * 0.42;
          const col = stickCols[(k + side * 2) % stickCols.length];
          const len = 24 + this.beatPulse * 9;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(sway);
          // Handle grip
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-1.8, -5, 3.6, 8);
          // Outer additive glow halo
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = col;
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.globalAlpha = 0.28 + this.beatPulse * 0.25;
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(0, -len);
          ctx.stroke();
          // Crisp colored tube
          ctx.lineWidth = 3.8;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.moveTo(0, -5);
          ctx.lineTo(0, -len);
          ctx.stroke();
          // Hot white inner filament
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.moveTo(0, -6);
          ctx.lineTo(0, -len + 1);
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
      const labels = ['왼쪽 · J', '가운데 · K', '오른쪽 · L'];
      ctx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      for (let lane = 0 as 0 | 1 | 2; lane < 3; lane = (lane + 1) as 0 | 1 | 2) {
        // A small negative depth puts the pads below the judgment line, inside the viewport.
        const sp = this.laneSpanAt(-0.01, lane);
        // Subtle ergonomic finger rest pad indicator (Middle finger slightly higher arc!)
        const arcOffset = lane === 1 ? -4 : 3;
        const cue = nextLanes[lane] && nextTime - st.songTimeSec <= approachSec;
        ctx.fillStyle = st.heldLanes[lane] ? 'rgba(56, 189, 248, 0.25)' : cue ? 'rgba(56, 189, 248, 0.15)' : 'rgba(15, 23, 42, 0.55)';
        ctx.strokeStyle = st.heldLanes[lane] || cue ? '#7dd3fc' : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(sp.x0 + 8, sp.y - 2 + arcOffset, sp.x1 - sp.x0 - 16, 28, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = st.heldLanes[lane] || cue ? '#ffffff' : 'rgba(203, 213, 225, 0.72)';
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

      // Give the next pending note or chord a high-contrast outline without changing its timing.
      // Pass C: Individual Crisp Beveled Notes (Tap / Critical Gold / Pink Flick / Hold Head)
      for (const n of st.notes) {
        if (n.hit || n.missed) continue;
        const d = (n.timeSec - st.songTimeSec) / approachSec;
        if (d < -0.12 || d > 1.0) continue;
        const sp = this.laneSpanAt(d, n.lane);
        const isNext = Math.abs(n.timeSec - nextTime) < 0.002;
        if (n.kind === 'CRITICAL') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#facc15', '#fef9c3', false, st.noteSkin, nowSec, isNext);
        } else if (n.kind === 'FLICK') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#fb7185', '#ffe4e6', true, st.noteSkin, nowSec, isNext);
        } else if (n.kind === 'HOLD') {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#10b981', '#d1fae5', false, st.noteSkin, nowSec, isNext);
        } else {
          this.drawNoteBar(ctx, sp.x0, sp.x1, sp.y, sp.scale, '#38bdf8', '#e0f2fe', false, st.noteSkin, nowSec, isNext);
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
    nowSec: number,
    isNext = false
  ): void {
    const pad = (x1 - x0) * 0.08;
    const nx = x0 + pad;
    const nw = Math.max(10, x1 - x0 - pad * 2);
    const nh = Math.max(8, 16 * scale);
    const ny = y - nh * 0.5;

    if (isNext) {
      ctx.fillStyle = '#071020';
      ctx.fillRect(nx - 4, ny - 4, nw + 8, nh + 8);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.strokeRect(nx - 3, ny - 3, nw + 6, nh + 6);
    }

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
