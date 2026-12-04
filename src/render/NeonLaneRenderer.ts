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

interface EqualizerTower {
  mesh: THREE.Mesh;
  baseH: number;
  phase: number;
  side: number;
}

function createGlowSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(125,211,252,0.85)');
  grad.addColorStop(0.65, 'rgba(168,85,247,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function createBuildingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#090b1d';
  g.fillRect(0, 0, 128, 256);

  for (let y = 10; y < 246; y += 16) {
    for (let x = 10; x < 118; x += 22) {
      if ((x * 7 + y * 13) % 5 !== 0) {
        g.fillStyle = (x + y) % 3 === 0 ? '#38bdf8' : '#f472b6';
        g.fillRect(x, y, 14, 8);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class NeonLaneRenderer {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraController: CameraController;
  private readonly renderer: THREE.WebGLRenderer;

  private readonly ballLight: THREE.PointLight;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sunMesh: THREE.Mesh;
  private readonly sunMat: THREE.ShaderMaterial;
  private readonly floorMat: THREE.ShaderMaterial;
  private readonly floorMesh: THREE.Mesh;
  private readonly starField: THREE.Points;

  private readonly mainBallGroup = new THREE.Group();
  private readonly mirrorBallGroup = new THREE.Group();
  private readonly ghostBallGroup = new THREE.Group();
  private readonly ballHalo: THREE.Sprite;
  private mainBallCore!: THREE.Mesh;
  private mirrorBallCore!: THREE.Mesh;

  private readonly arches: THREE.Mesh[] = [];
  private readonly towers: EqualizerTower[] = [];
  private readonly leftRail: THREE.Mesh;
  private readonly rightRail: THREE.Mesh;

  private readonly trailMeshes: THREE.Mesh[] = [];
  private readonly trailPositions: THREE.Vector3[] = [];
  private readonly particles: Particle[] = [];

  private squashAmount = 0;
  private beatEnergy = 0;
  private prevCraftX = 0;
  private smoothRoll = 0;
  private thrusters: THREE.Mesh[] = [];
  private lifeLiquidMats: THREE.ShaderMaterial[] = [];
  private lifeShellMats: THREE.ShaderMaterial[] = [];
  private targetLifeRatio = 1;
  private displayLifeRatio = 1;
  private lifeDamageFlash = 0;
  private lifeSlosh = 0;
  private currentSkinColor = new THREE.Color(0x38bdf8);
  private readonly tmpDangerCol = new THREE.Color(0xf43f5e);
  private readonly tmpFeverHorizon = new THREE.Color(0xfacc15);
  private currentAccent = new THREE.Color(0x38bdf8);
  private currentSecondary = new THREE.Color(0xa855f7);
  private currentBg = new THREE.Color(0x0b0724);

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = this.currentBg.clone();
    this.scene.fog = new THREE.FogExp2(0x0b0724, 0.0145);

    this.camera = new THREE.PerspectiveCamera(58, 9 / 16, 0.1, 220);
    this.cameraController = new CameraController(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Rich 3D Depth Lighting (Hemisphere + Key + Cyber Rim)
    this.scene.add(new THREE.HemisphereLight(0x93c5fd, 0x1e1038, 1.15));
    const dirLight = new THREE.DirectionalLight(0xf5d0fe, 1.65);
    dirLight.position.set(6, 16, 12);
    this.scene.add(dirLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.35);
    rimLight.position.set(-8, 10, -14);
    this.scene.add(rimLight);

    this.ballLight = new THREE.PointLight(0x38bdf8, 2.2, 14);
    this.scene.add(this.ballLight);

    // 1. Synthwave Aurora Sky Dome (GLSL Shader)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x050314) },
        uMid: { value: new THREE.Color(0x1e1048) },
        uHorizon: { value: new THREE.Color(0xec4899) },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform float uTime;
        varying vec3 vPos;
        void main() {
          vec3 n = normalize(vPos);
          float h = clamp(n.y * 1.45 + 0.12, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.35, h));
          col = mix(col, uTop, smoothstep(0.32, 0.88, h));
          // Subtle animated aurora wave
          float wave = sin(n.x * 7.0 + uTime * 1.1) * cos(n.z * 5.0 - uTime * 0.7);
          col += uHorizon * max(0.0, wave) * (1.0 - h) * 0.18;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(170, 24, 16), this.skyMat);
    this.scene.add(skyDome);

    // 2. Giant Retro Synthwave Striped Horizon Sun
    this.sunMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColorA: { value: new THREE.Color(0xfde047) },
        uColorB: { value: new THREE.Color(0xf43f5e) },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          if (d > 1.0) discard;
          float stripe = smoothstep(0.0, 0.12, sin((vUv.y - uTime * 0.04) * 52.0));
          float cut = vUv.y < 0.48 ? mix(0.2, 1.0, stripe) : 1.0;
          vec3 col = mix(uColorB, uColorA, vUv.y);
          float edge = 1.0 - smoothstep(0.92, 1.0, d);
          gl_FragColor = vec4(col * 1.35, cut * edge * 0.92);
        }
      `,
    });
    this.sunMesh = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), this.sunMat);
    this.sunMesh.position.set(0, 14, -125);
    this.scene.add(this.sunMesh);

    // 3. 550-Star Twinkling Cyber Starfield
    const starCount = 550;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 140;
      starPos[i * 3 + 1] = 2 + Math.random() * 55;
      starPos[i * 3 + 2] = -Math.random() * 160;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starField = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xe0f2fe, size: 0.35, transparent: true, opacity: 0.85 })
    );
    this.scene.add(this.starField);

    // 4. Glossy GLSL Neon Cyber-Highway Floor
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uAccent: { value: this.currentAccent.clone() },
        uSecondary: { value: this.currentSecondary.clone() },
        uScrollZ: { value: 0 },
        uBeat: { value: 0 },
      },
      vertexShader: `
        varying vec2 vWorldXZ;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uAccent;
        uniform vec3 uSecondary;
        uniform float uScrollZ;
        uniform float uBeat;
        varying vec2 vWorldXZ;
        void main() {
          vec2 p = vec2(vWorldXZ.x, vWorldXZ.y);
          // Perspective grid
          vec2 grid = abs(fract(p * vec2(0.45, 0.25) - 0.5) - 0.5) / fwidth(p * vec2(0.45, 0.25));
          float line = 1.0 - min(min(grid.x, grid.y), 1.0);

          // Center highway glowing lane glow
          float inLane = 1.0 - smoothstep(3.4, 4.3, abs(p.x));
          // Scrolling neon chevrons down the center
          float chev = sin(p.y * 0.9 + abs(p.x) * 1.6);
          float chevLine = smoothstep(0.86, 0.98, chev) * inLane * 0.45;

          vec3 base = vec3(0.025, 0.03, 0.09);
          vec3 gridCol = mix(uSecondary, uAccent, inLane) * line * (0.48 + uBeat * 0.55);
          vec3 col = base + gridCol + uAccent * chevLine * (0.7 + uBeat * 0.8);
          // Distance horizon fade
          float distFade = exp(-max(0.0, -(p.y - uScrollZ) - 18.0) * 0.018);
          gl_FragColor = vec4(col * distFade, 1.0);
        }
      `,
    });
    this.floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 190), this.floorMat);
    this.floorMesh.rotation.x = -Math.PI * 0.5;
    this.floorMesh.position.set(0, -1.25, -60);
    this.scene.add(this.floorMesh);

    // 5. Dual 3D Sculpted Metallic Highway Curb Walls + Neon Edge Rails
    const railGeo = new THREE.BoxGeometry(0.42, 0.65, 180);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.88,
    });
    this.leftRail = new THREE.Mesh(railGeo, railMat);
    this.rightRail = new THREE.Mesh(railGeo, railMat);
    this.leftRail.position.set(-(GAME_CONFIG.LANE_HALF_WIDTH + 0.85), -0.45, -60);
    this.rightRail.position.set(GAME_CONFIG.LANE_HALF_WIDTH + 0.85, -0.45, -60);
    this.scene.add(this.leftRail, this.rightRail);

    // 6. Sculpted 3D Metallic Cyber Portal Arches
    const archGeo = new THREE.TorusGeometry(GAME_CONFIG.LANE_HALF_WIDTH + 3.4, 0.22, 12, 8, Math.PI);
    for (let i = 0; i < 10; i++) {
      const archMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: i % 2 === 0 ? 0x38bdf8 : 0xf472b6,
        emissiveIntensity: 0.78,
        roughness: 0.22,
        metalness: 0.88,
      });
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(0, -0.5, -i * 13);
      this.scene.add(arch);
      this.arches.push(arch);
    }

    // 7. Audio-Reactive Cyber-City Equalizer Skyline Towers!
    const bldgTex = createBuildingTexture();
    const towerGeo = new THREE.BoxGeometry(2.1, 1, 2.1);
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const laneIdx = Math.floor(i / 2);
      const baseH = 4.5 + ((i * 37) % 10);
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e1b4b,
        map: bldgTex,
        emissive: side < 0 ? 0x38bdf8 : 0xf472b6,
        emissiveMap: bldgTex,
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.6,
      });
      const mesh = new THREE.Mesh(towerGeo, mat);
      mesh.scale.set(1, baseH, 1);
      mesh.position.set(side * (7.2 + (i % 3) * 2.4), baseH * 0.5 - 1.25, -laneIdx * 9.5);
      this.scene.add(mesh);
      this.towers.push({ mesh, baseH, phase: i * 0.7, side });
    }

    // 8. Hero Ball, Additive Halo Sprite, Mirror Ball & Rival Ghost Ball
    this.scene.add(this.mainBallGroup);
    this.scene.add(this.mirrorBallGroup);
    this.mirrorBallGroup.visible = false;

    const haloMat = new THREE.SpriteMaterial({
      map: createGlowSpriteTexture(),
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ballHalo = new THREE.Sprite(haloMat);
    this.ballHalo.scale.set(1.15, 1.15, 1);
    this.scene.add(this.ballHalo);

    const ghostGeo = new THREE.SphereGeometry(GAME_CONFIG.BALL_RADIUS * 0.96, 20, 20);
    const ghostOrb = new THREE.Mesh(
      ghostGeo,
      new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.55 })
    );
    const ghostRing = new THREE.Mesh(
      new THREE.TorusGeometry(GAME_CONFIG.BALL_RADIUS * 1.45, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.8 })
    );
    ghostRing.rotation.x = Math.PI * 0.5;
    this.ghostBallGroup.add(ghostOrb, ghostRing);
    this.ghostBallGroup.visible = false;
    this.scene.add(this.ghostBallGroup);

    // 9. Luminous Plasma Ribbon Trail
    const trailGeo = new THREE.SphereGeometry(GAME_CONFIG.BALL_RADIUS * 0.72, 12, 12);
    for (let i = 0; i < 18; i++) {
      const tMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: (1 - i / 18) * 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(trailGeo, tMat);
      m.visible = false;
      this.scene.add(m);
      this.trailMeshes.push(m);
      this.trailPositions.push(new THREE.Vector3(0, 0.4, 0));
    }

    // 10. 72-Particle HDR Spark Burst Pool
    const sparkGeo = new THREE.OctahedronGeometry(0.12, 0);
    for (let i = 0; i < 72; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, sMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.45 });
    }

    this.applySkin(BALL_SKINS[0]);
    this.resize();
  }

  applySkin(skin: SkinSpec): void {
    this.currentSkinColor.setHex(skin.color);
    this.lifeLiquidMats = [];
    this.lifeShellMats = [];
    this.rebuildBallVisual(this.mainBallGroup, skin, false);
    this.rebuildBallVisual(this.mirrorBallGroup, skin, true);
    this.ballLight.color.setHex(skin.color);
    this.ballHalo.material.color.setHex(skin.color);
    for (const tm of this.trailMeshes) {
      (tm.material as THREE.MeshBasicMaterial).color.setHex(skin.color);
    }
  }

  setLifeRatio(ratio: number, immediate = false): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (clamped < this.targetLifeRatio - 0.001) {
      this.lifeSlosh = Math.min(1.4, this.lifeSlosh + 0.95);
    }
    this.targetLifeRatio = clamped;
    if (immediate) {
      this.displayLifeRatio = clamped;
      this.lifeDamageFlash = 0;
      this.lifeSlosh = 0;
    }
  }

  triggerLifeDamageFlash(): void {
    this.lifeDamageFlash = 1.0;
    this.lifeSlosh = 1.35;
  }

  private createLifeOrb(primaryHex: number): THREE.Group {
    const orbGroup = new THREE.Group();
    const orbRadius = GAME_CONFIG.BALL_RADIUS * 1.48; // ~0.474 for crisp readability on mobile

    // Inner 3D Liquid Life Core (fills from bottom 0% to top 100%)
    const liquidMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: {
        uFill: { value: this.displayLifeRatio },
        uTime: { value: 0 },
        uSlosh: { value: 0 },
        uDamageFlash: { value: 0 },
        uColorHigh: { value: new THREE.Color(primaryHex) },
        uColorMid: { value: new THREE.Color(0xfacc15) },
        uColorLow: { value: new THREE.Color(0xf43f5e) },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;
        void main() {
          vLocalPos = position;
          vNormalDir = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uFill;
        uniform float uTime;
        uniform float uSlosh;
        uniform float uDamageFlash;
        uniform vec3 uColorHigh;
        uniform vec3 uColorMid;
        uniform vec3 uColorLow;
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;
        void main() {
          // Normalize Y inside inner sphere (-R .. +R -> 0 .. 1)
          float r = ${(orbRadius * 0.88).toFixed(4)};
          float h = clamp((vLocalPos.y / r) * 0.5 + 0.5, 0.0, 1.0);
          float waveAmp = 0.032 + uSlosh * 0.085;
          float wave = sin(vLocalPos.x * 11.0 + uTime * 5.2) * cos(vLocalPos.z * 11.0 - uTime * 4.4) * waveAmp;
          float fillLevel = clamp(uFill, 0.0, 1.0) + (uFill > 0.01 && uFill < 0.99 ? wave : 0.0);

          if (h > fillLevel) discard;

          // Color transitions smoothly: High (Skin/Cyan) -> Mid (Gold) -> Low (Crimson)
          vec3 col = mix(uColorLow, uColorMid, smoothstep(0.18, 0.52, uFill));
          col = mix(col, uColorHigh, smoothstep(0.48, 0.82, uFill));

          // Low life warning pulse
          float lowPulse = (1.0 - smoothstep(0.0, 0.34, uFill)) * (0.5 + 0.5 * sin(uTime * 14.0));
          col = mix(col, vec3(1.0, 0.16, 0.34), max(lowPulse * 0.65, uDamageFlash * 0.85));

          // Crisp meniscus line at the liquid surface (controlled brightness so it won't blow out bloom)
          float distToTop = abs(fillLevel - h);
          float meniscus = smoothstep(0.08, 0.0, distToTop) * step(0.02, uFill) * step(uFill, 0.985);
          // Depth shading + clean vivid core
          float rim = pow(1.0 - abs(vNormalDir.z), 1.8);
          vec3 finalCol = col * (0.58 + h * 0.24 + rim * 0.22) + vec3(0.88, 0.96, 1.0) * meniscus * 0.48;

          gl_FragColor = vec4(finalCol, 0.92);
        }
      `,
    });
    const liquidMesh = new THREE.Mesh(new THREE.SphereGeometry(orbRadius * 0.88, 28, 24), liquidMat);
    orbGroup.add(liquidMesh);
    this.lifeLiquidMats.push(liquidMat);

    // Outer Translucent Crystal Glass Shell with Fresnel Neon Rim
    const shellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uRimColor: { value: new THREE.Color(primaryHex) },
        uDamageFlash: { value: 0 },
        uFill: { value: this.displayLifeRatio },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalV = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uRimColor;
        uniform float uDamageFlash;
        uniform float uFill;
        uniform float uTime;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(vViewPos);
          float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.2);
          float lowWarn = (1.0 - smoothstep(0.0, 0.34, uFill)) * (0.5 + 0.5 * sin(uTime * 14.0));
          vec3 rimCol = mix(uRimColor, vec3(1.0, 0.2, 0.38), max(lowWarn * 0.75, uDamageFlash));
          vec3 col = mix(vec3(0.04, 0.07, 0.16), rimCol * 0.85, fresnel) + vec3(0.85) * pow(fresnel, 4.5) * 0.25;
          float alpha = clamp(0.10 + fresnel * 0.52, 0.10, 0.62);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const shellMesh = new THREE.Mesh(new THREE.SphereGeometry(orbRadius, 28, 24), shellMat);
    orbGroup.add(shellMesh);
    this.lifeShellMats.push(shellMat);

    return orbGroup;
  }

  private rebuildBallVisual(target: THREE.Group, skin: SkinSpec, isMirror: boolean): void {
    while (target.children.length > 0) target.remove(target.children[0]);
    if (!isMirror) this.thrusters = [];

    const primary = isMirror ? 0x22d3ee : skin.color;
    const neonMat = new THREE.MeshBasicMaterial({ color: primary });
    const whiteHotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });

    const craft = new THREE.Group();

    // Central Translucent Crystal Life Orb (shows remaining life filled inside the ball!)
    const lifeOrb = this.createLifeOrb(primary);
    craft.add(lifeOrb);

    // Skin-specific sleek outer accents framing the life orb without obscuring it
    if (skin.style === 'hoverboard') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 10, 32), neonMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = -0.34;
      const underRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 8, 24), whiteHotMat);
      underRing.rotation.x = Math.PI * 0.5;
      underRing.position.y = -0.44;
      craft.add(ring, underRing);
    } else if (skin.style === 'valkyrie') {
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.24), neonMat);
      wingL.position.set(-0.68, 0.04, 0.06);
      wingL.rotation.z = 0.28;
      wingL.rotation.y = 0.3;
      const wingR = wingL.clone();
      wingR.position.x = 0.68;
      wingR.rotation.z = -0.28;
      wingR.rotation.y = -0.3;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.028, 8, 28), whiteHotMat);
      halo.rotation.x = Math.PI * 0.48;
      craft.add(wingL, wingR, halo);
    } else if (skin.style === 'phantom') {
      const cage = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.62, 0),
        new THREE.MeshBasicMaterial({ color: primary, wireframe: true, transparent: true, opacity: 0.75 })
      );
      craft.add(cage);
    } else {
      // Default CYBER JET X-1: sleek glowing equator ring + swept side fins
      const eqRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.028, 8, 32), neonMat);
      eqRing.rotation.x = Math.PI * 0.5;
      const finL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.045, 0.26), neonMat);
      finL.position.set(-0.62, -0.04, 0.1);
      finL.rotation.y = 0.42;
      const finR = finL.clone();
      finR.position.x = 0.62;
      finR.rotation.y = -0.42;
      craft.add(eqRing, finL, finR);
    }

    // Twin Pulsing Plasma Jet Exhaust Cones behind the orb
    const coneGeo = new THREE.ConeGeometry(0.085, 0.42, 10);
    const thrL = new THREE.Mesh(coneGeo, flameMat);
    thrL.rotation.x = Math.PI * 0.5;
    thrL.position.set(-0.22, -0.06, 0.64);
    const thrR = thrL.clone();
    thrR.position.x = 0.22;
    craft.add(thrL, thrR);
    if (!isMirror) this.thrusters.push(thrL, thrR);

    target.add(craft);
    if (isMirror) this.mirrorBallCore = craft as unknown as THREE.Mesh;
    else this.mainBallCore = craft as unknown as THREE.Mesh;
  }

  setTrackTheme(accentHex: number, secondaryHex: number, bgHex: number): void {
    this.currentAccent.setHex(accentHex);
    this.currentSecondary.setHex(secondaryHex);
    this.currentBg.setHex(bgHex);

    this.floorMat.uniforms.uAccent.value.copy(this.currentAccent);
    this.floorMat.uniforms.uSecondary.value.copy(this.currentSecondary);
    this.skyMat.uniforms.uHorizon.value.copy(this.currentSecondary);
    this.sunMat.uniforms.uColorB.value.copy(this.currentSecondary);

    (this.leftRail.material as THREE.MeshStandardMaterial).emissive.setHex(accentHex);
    this.arches.forEach((a, idx) => {
      (a.material as THREE.MeshStandardMaterial).emissive.setHex(idx % 2 === 0 ? accentHex : secondaryHex);
    });
  }

  spawnLandingBurst(x: number, z: number, grade: JudgeGrade, isSpring: boolean): void {
    this.squashAmount = isSpring ? 0.48 : 0.34;
    this.beatEnergy = Math.min(1.5, this.beatEnergy + (grade === 'PERFECT' ? 1.15 : 0.75));
    const color =
      grade === 'PERFECT'
        ? isSpring
          ? 0xfde047
          : 0x7dd3fc
        : grade === 'SPARK_SAVE'
          ? 0xfacc15
          : grade === 'MISS'
            ? 0xf43f5e
            : 0xe879f9;
    const count = grade === 'PERFECT' ? 22 : 14;
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      const angle = (Math.PI * 2 * spawned) / count + Math.random() * 0.45;
      const spd = (isSpring ? 7.5 : 4.8) + Math.random() * 3.4;
      p.mesh.position.set(x, 0.18, z);
      p.vx = Math.cos(angle) * spd;
      p.vy = 3.2 + Math.random() * 4.4;
      p.vz = Math.sin(angle) * spd;
      p.maxLife = 0.42 + Math.random() * 0.22;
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
    const nowSec = performance.now() * 0.001;
    this.beatEnergy = Math.max(0, this.beatEnergy - dtSec * 3.6);

    // Smoothly animate internal liquid life gauge, slosh wave & damage flash
    this.displayLifeRatio += (this.targetLifeRatio - this.displayLifeRatio) * Math.min(1, dtSec * 7.5);
    this.lifeDamageFlash = Math.max(0, this.lifeDamageFlash - dtSec * 2.8);
    this.lifeSlosh = Math.max(0, this.lifeSlosh - dtSec * 2.2);

    for (const lm of this.lifeLiquidMats) {
      lm.uniforms.uFill.value = isLobby ? 1.0 : this.displayLifeRatio;
      lm.uniforms.uTime.value = nowSec;
      lm.uniforms.uSlosh.value = this.lifeSlosh;
      lm.uniforms.uDamageFlash.value = this.lifeDamageFlash;
    }
    for (const sm of this.lifeShellMats) {
      sm.uniforms.uFill.value = isLobby ? 1.0 : this.displayLifeRatio;
      sm.uniforms.uTime.value = nowSec;
      sm.uniforms.uDamageFlash.value = this.lifeDamageFlash;
    }

    // Tint ball halo & point light red when life is critical or taking damage (zero per-frame allocation)
    const critFactor = isLobby ? 0 : Math.max(this.lifeDamageFlash, Math.max(0, 1 - this.displayLifeRatio / 0.35));
    this.ballHalo.material.color.copy(this.currentSkinColor).lerp(this.tmpDangerCol, critFactor * 0.85);
    this.ballLight.color.copy(this.currentSkinColor).lerp(this.tmpDangerCol, critFactor * 0.85);

    // Update shaders
    this.skyMat.uniforms.uTime.value = nowSec;
    this.sunMat.uniforms.uTime.value = nowSec;
    this.floorMat.uniforms.uScrollZ.value = ball.z;
    this.floorMat.uniforms.uBeat.value = this.beatEnergy + (feverActive ? 0.55 : 0);

    const targetHorizon = feverActive ? this.tmpFeverHorizon : this.currentSecondary;
    this.skyMat.uniforms.uHorizon.value.lerp(targetHorizon, Math.min(1, dtSec * 3.5));

    // Aerodynamic Cyber Hover-Craft Flight Banking, Pitch & 360 Barrel Roll!
    this.squashAmount = Math.max(0, this.squashAmount - dtSec * 3.0);
    const activeX = ball.dualSplitOffset > 0 ? ball.dualSplitOffset : ball.x;
    const vx = (activeX - this.prevCraftX) / Math.max(0.004, dtSec);
    this.prevCraftX = activeX;
    const targetRoll = Math.max(-0.68, Math.min(0.68, -vx * 0.065));
    this.smoothRoll += (targetRoll - this.smoothRoll) * Math.min(1, dtSec * 12);

    const pitch = ball.isRailGlide ? 0.04 : (0.48 - ball.normalizedProgress) * 0.42;
    const barrelRoll = ball.isSpringArc ? ball.normalizedProgress * Math.PI * 2 : 0;

    const ballY = ball.y + GAME_CONFIG.BALL_RADIUS + 0.06;
    if (ball.dualSplitOffset > 0) {
      this.mainBallGroup.position.set(ball.dualSplitOffset, ballY, ball.z);
      this.mirrorBallGroup.visible = true;
      this.mirrorBallGroup.position.set(-ball.dualSplitOffset, ballY, ball.z);
      this.mirrorBallGroup.rotation.set(pitch, 0, -this.smoothRoll - barrelRoll);
    } else {
      this.mainBallGroup.position.set(ball.x, ballY, ball.z);
      this.mirrorBallGroup.visible = false;
    }
    this.mainBallGroup.rotation.set(pitch, 0, this.smoothRoll + barrelRoll);
    const boostScale = 1 + this.squashAmount * 0.16;
    this.mainBallGroup.scale.set(boostScale, 1 / boostScale, boostScale);

    // Pulse twin jet exhaust flames to the beat!
    const flameStretch = 0.85 + Math.sin(nowSec * 42) * 0.22 + this.beatEnergy * 0.9 + (feverActive ? 0.6 : 0);
    for (const thr of this.thrusters) {
      thr.scale.set(1, flameStretch, 1);
    }

    this.ballHalo.position.copy(this.mainBallGroup.position);
    const haloScale = 1.12 + this.beatEnergy * 0.25 + (feverActive ? 0.22 : 0);
    this.ballHalo.scale.set(haloScale, haloScale, 1);
    this.ballLight.position.set(this.mainBallGroup.position.x, ballY + 1.5, ball.z + 0.8);

    // Ghost rival ball
    if (ghostPos && !isLobby) {
      this.ghostBallGroup.visible = true;
      this.ghostBallGroup.position.set(ghostPos.x, ghostPos.y + GAME_CONFIG.BALL_RADIUS, ghostPos.z);
      this.ghostBallGroup.rotation.y += dtSec * 4.5;
    } else {
      this.ghostBallGroup.visible = false;
    }

    // Infinite corridor, horizon sun, starfield & equalizer towers
    this.floorMesh.position.z = ball.z - 62;
    this.leftRail.position.z = ball.z - 55;
    this.rightRail.position.z = ball.z - 55;
    this.sunMesh.position.z = ball.z - 125;
    this.starField.position.z = ball.z;

    for (const arch of this.arches) {
      if (arch.position.z > ball.z + 10) arch.position.z -= 130;
      const pulse = 1 + this.beatEnergy * 0.06;
      arch.scale.set(pulse, pulse, 1);
      if (feverActive) arch.rotation.z += dtSec * 0.45;
    }

    for (const t of this.towers) {
      if (t.mesh.position.z > ball.z + 12) t.mesh.position.z -= 133;
      const eq = 1 + Math.abs(Math.sin(nowSec * 3.8 + t.phase)) * (0.28 + this.beatEnergy * 0.55);
      const h = t.baseH * eq;
      t.mesh.scale.y = h;
      t.mesh.position.y = h * 0.5 - 1.25;
    }

    // Luminous plasma ribbon trail
    if (!isLobby) {
      for (let i = this.trailPositions.length - 1; i > 0; i--) {
        this.trailPositions[i].lerp(this.trailPositions[i - 1], 0.68);
      }
      this.trailPositions[0].copy(this.mainBallGroup.position);
      for (let i = 0; i < this.trailMeshes.length; i++) {
        const m = this.trailMeshes[i];
        m.visible = true;
        m.position.copy(this.trailPositions[i]);
        const s = Math.max(0.14, 1 - i / this.trailMeshes.length);
        m.scale.setScalar(s);
      }
    } else {
      for (const m of this.trailMeshes) m.visible = false;
    }

    // Update HDR particles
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
      p.mesh.scale.setScalar(ratio * 1.2);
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
