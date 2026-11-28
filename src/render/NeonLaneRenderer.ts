import * as THREE from 'three';
import { BALL_SKINS, GAME_CONFIG, type SkinSpec } from '../config/gameConfig';
import type { BallTransform } from '../gameplay/BouncePhysics';
import type { JudgeGrade } from '../gameplay/LandingJudge';
import { CameraController } from './CameraController';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class NeonLaneRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraController: CameraController;
  private readonly renderer: THREE.WebGLRenderer;

  private readonly ambientLight: THREE.AmbientLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly ballLight: THREE.PointLight;

  private readonly mainBallGroup = new THREE.Group();
  private readonly mirrorBallGroup = new THREE.Group();
  private readonly ghostBallGroup = new THREE.Group();
  private mainBallCore!: THREE.Mesh;
  private mirrorBallCore!: THREE.Mesh;

  private readonly arches: THREE.Mesh[] = [];
  private readonly leftRail: THREE.Mesh;
  private readonly rightRail: THREE.Mesh;
  private readonly floorGrid: THREE.GridHelper;

  private readonly trailMeshes: THREE.Mesh[] = [];
  private readonly trailPositions: THREE.Vector3[] = [];
  private readonly particles: Particle[] = [];

  private squashAmount = 0;
  private currentAccent = 0x38bdf8;
  private currentBg = 0x070a1c;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.currentBg);
    this.scene.fog = new THREE.FogExp2(this.currentBg, 0.022);

    this.camera = new THREE.PerspectiveCamera(58, 9 / 16, 0.1, 160);
    this.cameraController = new CameraController(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;

    this.ambientLight = new THREE.AmbientLight(0xdbeafe, 0.9);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
    this.dirLight.position.set(4, 12, 8);
    this.scene.add(this.dirLight);

    this.ballLight = new THREE.PointLight(0x38bdf8, 3.2, 16);
    this.scene.add(this.ballLight);

    // Infinite neon corridor floor grid
    this.floorGrid = new THREE.GridHelper(180, 48, 0x38bdf8, 0x1e293b);
    this.floorGrid.position.y = -1.6;
    this.scene.add(this.floorGrid);

    // Glowing side boundary energy rails
    const railGeo = new THREE.BoxGeometry(0.14, 0.14, 180);
    const railMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.leftRail = new THREE.Mesh(railGeo, railMat);
    this.rightRail = new THREE.Mesh(railGeo, railMat);
    this.leftRail.position.set(-(GAME_CONFIG.LANE_HALF_WIDTH + 0.65), -0.35, -60);
    this.rightRail.position.set(GAME_CONFIG.LANE_HALF_WIDTH + 0.65, -0.35, -60);
    this.scene.add(this.leftRail, this.rightRail);

    // Perspective synthwave neon arches
    const archGeo = new THREE.TorusGeometry(GAME_CONFIG.LANE_HALF_WIDTH + 2.8, 0.06, 8, 32, Math.PI);
    for (let i = 0; i < 10; i++) {
      const archMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x38bdf8 : 0xa855f7,
        transparent: true,
        opacity: 0.42,
      });
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(0, -0.5, -i * 12);
      this.scene.add(arch);
      this.arches.push(arch);
    }

    // Build player ball, twin mirror ball, and rival ghost ball
    this.scene.add(this.mainBallGroup);
    this.scene.add(this.mirrorBallGroup);
    this.mirrorBallGroup.visible = false;

    const ghostGeo = new THREE.SphereGeometry(GAME_CONFIG.BALL_RADIUS * 0.96, 18, 18);
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.48,
      wireframe: false,
    });
    const ghostOrb = new THREE.Mesh(ghostGeo, ghostMat);
    const ghostRing = new THREE.Mesh(
      new THREE.TorusGeometry(GAME_CONFIG.BALL_RADIUS * 1.4, 0.035, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.65 })
    );
    ghostRing.rotation.x = Math.PI * 0.5;
    this.ghostBallGroup.add(ghostOrb, ghostRing);
    this.ghostBallGroup.visible = false;
    this.scene.add(this.ghostBallGroup);

    // Pooled glowing trail beads
    const trailGeo = new THREE.SphereGeometry(GAME_CONFIG.BALL_RADIUS * 0.58, 10, 10);
    for (let i = 0; i < 14; i++) {
      const tMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: (1 - i / 14) * 0.45,
      });
      const m = new THREE.Mesh(trailGeo, tMat);
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
      this.trailPositions.push(new THREE.Vector3(0, 0.4, 0));
    }

    // Pooled shatter sparks
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 48; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(sparkGeo, sMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4 });
    }

    this.applySkin(BALL_SKINS[0]);
    this.resize();
  }

  applySkin(skin: SkinSpec): void {
    this.rebuildBallVisual(this.mainBallGroup, skin, false);
    this.rebuildBallVisual(this.mirrorBallGroup, skin, true);
    this.ballLight.color.setHex(skin.color);
    for (const tm of this.trailMeshes) {
      (tm.material as THREE.MeshBasicMaterial).color.setHex(skin.color);
    }
  }

  private rebuildBallVisual(target: THREE.Group, skin: SkinSpec, isMirror: boolean): void {
    while (target.children.length > 0) {
      target.remove(target.children[0]);
    }
    const baseColor = isMirror ? 0x22d3ee : skin.color;
    const emissiveColor = isMirror ? 0x06b6d4 : skin.emissive;

    const coreGeo =
      skin.style === 'prism'
        ? new THREE.OctahedronGeometry(GAME_CONFIG.BALL_RADIUS * 1.15, 0)
        : new THREE.SphereGeometry(GAME_CONFIG.BALL_RADIUS, 24, 24);
    const coreMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: emissiveColor,
      emissiveIntensity: 1.45,
      roughness: 0.15,
      metalness: 0.35,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    target.add(core);
    if (isMirror) this.mirrorBallCore = core;
    else this.mainBallCore = core;

    if (skin.style === 'core' || skin.style === 'plasma') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(GAME_CONFIG.BALL_RADIUS * 1.38, 0.032, 8, 28),
        new THREE.MeshBasicMaterial({ color: skin.style === 'plasma' ? 0xfef08a : 0xe0f2fe })
      );
      ring.rotation.x = Math.PI * 0.42;
      target.add(ring);
    } else if (skin.style === 'cat') {
      const earGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
      const earMat = new THREE.MeshBasicMaterial({ color: 0xfbcfe8 });
      const earL = new THREE.Mesh(earGeo, earMat);
      const earR = new THREE.Mesh(earGeo, earMat);
      earL.position.set(-0.18, 0.28, 0);
      earL.rotation.z = 0.28;
      earR.position.set(0.18, 0.28, 0);
      earR.rotation.z = -0.28;
      target.add(earL, earR);
    } else if (skin.style === 'prism') {
      const cage = new THREE.Mesh(
        new THREE.OctahedronGeometry(GAME_CONFIG.BALL_RADIUS * 1.45, 0),
        new THREE.MeshBasicMaterial({ color: 0xa7f3d0, wireframe: true })
      );
      target.add(cage);
    }
  }

  setTrackTheme(accentHex: number, secondaryHex: number, bgHex: number): void {
    this.currentAccent = accentHex;
    this.currentBg = bgHex;
    this.scene.background = new THREE.Color(bgHex);
    (this.scene.fog as THREE.FogExp2).color.setHex(bgHex);
    (this.leftRail.material as THREE.MeshBasicMaterial).color.setHex(accentHex);
    this.arches.forEach((a, idx) => {
      (a.material as THREE.MeshBasicMaterial).color.setHex(idx % 2 === 0 ? accentHex : secondaryHex);
    });
  }

  spawnLandingBurst(x: number, z: number, grade: JudgeGrade, isSpring: boolean): void {
    this.squashAmount = isSpring ? 0.45 : 0.32;
    const color =
      grade === 'PERFECT'
        ? isSpring
          ? 0xfacc15
          : 0x38bdf8
        : grade === 'SPARK_SAVE'
          ? 0xf59e0b
          : grade === 'MISS'
            ? 0xf43f5e
            : 0xa855f7;
    const count = grade === 'PERFECT' ? 16 : 10;
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      const angle = (Math.PI * 2 * spawned) / count + Math.random() * 0.4;
      const spd = (isSpring ? 6.5 : 4.2) + Math.random() * 2.8;
      p.mesh.position.set(x, 0.15, z);
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.6 + Math.random() * 3.8;
      p.vz = Math.sin(angle) * spd;
      p.maxLife = 0.36 + Math.random() * 0.18;
      p.life = p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
      p.mesh.visible = true;
      spawned++;
      if (spawned >= count) break;
    }
  }

  spawnGlitchBurst(x: number, z: number): void {
    this.spawnLandingBurst(x, z, 'MISS', false);
    this.cameraController.triggerShake(0.45);
  }

  resetTrail(x: number, y: number, z: number): void {
    for (let i = 0; i < this.trailMeshes.length; i++) {
      this.trailPositions[i].set(x, y, z);
      this.trailMeshes[i].visible = false;
    }
  }

  renderFrame(
    dtSec: number,
    ball: BallTransform,
    ghostPos: { x: number; y: number; z: number } | null,
    feverActive: boolean,
    isLobby: boolean
  ): void {
    // Update background glow for Fever Overdrive
    const targetBg = feverActive ? 0x1e072e : this.currentBg;
    (this.scene.background as THREE.Color).lerp(new THREE.Color(targetBg), Math.min(1, dtSec * 4));
    (this.scene.fog as THREE.FogExp2).color.copy(this.scene.background as THREE.Color);
    (this.leftRail.material as THREE.MeshBasicMaterial).color.setHex(feverActive ? 0xfacc15 : this.currentAccent);

    // Squash & stretch recovery
    this.squashAmount = Math.max(0, this.squashAmount - dtSec * 2.4);
    const sx = 1 + this.squashAmount * 0.55;
    const sy = 1 - this.squashAmount * 0.42;

    const ballY = ball.y + GAME_CONFIG.BALL_RADIUS;
    if (ball.dualSplitOffset > 0) {
      this.mainBallGroup.position.set(ball.dualSplitOffset, ballY, ball.z);
      this.mirrorBallGroup.visible = true;
      this.mirrorBallGroup.position.set(-ball.dualSplitOffset, ballY, ball.z);
      this.mirrorBallGroup.scale.set(sx, sy, sx);
      if (this.mirrorBallCore) this.mirrorBallCore.rotation.x -= dtSec * 7;
    } else {
      this.mainBallGroup.position.set(ball.x, ballY, ball.z);
      this.mirrorBallGroup.visible = false;
    }
    this.mainBallGroup.scale.set(sx, sy, sx);
    if (this.mainBallCore) {
      this.mainBallCore.rotation.x -= dtSec * 7;
      this.mainBallCore.rotation.y += dtSec * 2.4;
    }

    this.ballLight.position.set(this.mainBallGroup.position.x, ballY + 1.4, ball.z + 0.8);

    // Ghost rival ball
    if (ghostPos && !isLobby) {
      this.ghostBallGroup.visible = true;
      this.ghostBallGroup.position.set(ghostPos.x, ghostPos.y + GAME_CONFIG.BALL_RADIUS, ghostPos.z);
      this.ghostBallGroup.rotation.y += dtSec * 4.5;
    } else {
      this.ghostBallGroup.visible = false;
    }

    // Infinite corridor leapfrogging
    this.floorGrid.position.z = Math.floor(ball.z / 8) * 8 - 36;
    this.leftRail.position.z = ball.z - 40;
    this.rightRail.position.z = ball.z - 40;
    for (const arch of this.arches) {
      if (arch.position.z > ball.z + 10) {
        arch.position.z -= 120;
      }
      if (feverActive) arch.rotation.z += dtSec * 0.4;
    }

    // Smooth ribbon trail
    if (!isLobby) {
      for (let i = this.trailPositions.length - 1; i > 0; i--) {
        this.trailPositions[i].lerp(this.trailPositions[i - 1], 0.62);
      }
      this.trailPositions[0].copy(this.mainBallGroup.position);
      for (let i = 0; i < this.trailMeshes.length; i++) {
        const m = this.trailMeshes[i];
        m.visible = true;
        m.position.copy(this.trailPositions[i]);
        const s = Math.max(0.18, 1 - i / this.trailMeshes.length);
        m.scale.setScalar(s);
      }
    } else {
      for (const m of this.trailMeshes) m.visible = false;
    }

    // Update particles
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dtSec;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 14 * dtSec;
      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += p.vy * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      p.mesh.rotation.x += dtSec * 8;
      p.mesh.rotation.y += dtSec * 6;
      const ratio = p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      p.mesh.scale.setScalar(ratio);
    }

    this.cameraController.update(dtSec, this.mainBallGroup.position.x, ball.y, ball.z, feverActive, isLobby);
    this.renderer.render(this.scene, this.camera);
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cameraController.resize(w, h);
  }
}
