import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import type { BeatNode } from './BouncePhysics';

export interface PooledTileVisual {
  group: THREE.Group;
  mainMesh: THREE.Mesh;
  mainRim: THREE.Mesh;
  mainBase: THREE.Mesh;
  rampMesh: THREE.Mesh;
  railGuardL: THREE.Mesh;
  railGuardR: THREE.Mesh;
  mirrorMesh: THREE.Mesh;
  mirrorRim: THREE.Mesh;
  hoopMesh: THREE.Mesh;
  hoopInner: THREE.Mesh;
  barrierGroup: THREE.Group;
  glitchMesh: THREE.Mesh;
  glitchRing: THREE.Mesh;
  rippleMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
  rippleLife: number;
  hitBounce: number;
  inUse: boolean;
  nodeIndex: number;
}

function createPadTexture(accentCss: string, label: 'PAD' | 'SPRING' | 'RAIL' | 'SPLIT'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;

  // Glossy dark glass base
  const grad = g.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(1, '#090d1f');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  // Outer glowing neon border
  g.strokeStyle = accentCss;
  g.lineWidth = 18;
  g.shadowColor = accentCss;
  g.shadowBlur = 22;
  g.strokeRect(14, 14, 228, 228);

  // Inner crisp white-hot core line
  g.strokeStyle = '#ffffff';
  g.lineWidth = 4;
  g.shadowBlur = 8;
  g.strokeRect(22, 22, 212, 212);

  // Center PERFECT target bullseye / icon
  g.strokeStyle = accentCss;
  g.lineWidth = 6;
  if (label === 'SPRING') {
    // Double up-chevron
    g.beginPath();
    g.moveTo(64, 170); g.lineTo(128, 102); g.lineTo(192, 170);
    g.moveTo(78, 125); g.lineTo(128, 72); g.lineTo(178, 125);
    g.stroke();
  } else if (label === 'RAIL') {
    // Speed stripes
    for (let y = 52; y <= 204; y += 38) {
      g.beginPath();
      g.moveTo(72, y + 18); g.lineTo(128, y - 10); g.lineTo(184, y + 18);
      g.stroke();
    }
  } else if (label === 'SPLIT') {
    // Twin diamond core
    g.beginPath();
    g.arc(128, 128, 44, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(128, 128, 14, 0, Math.PI * 2);
    g.fill();
  } else {
    // Glowing center PERFECT diamond
    g.beginPath();
    g.moveTo(128, 72); g.lineTo(184, 128); g.lineTo(128, 184); g.lineTo(72, 128);
    g.closePath();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(128, 128, 12, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export class TileSpawner {
  private readonly pool: PooledTileVisual[] = [];
  private readonly activeMap = new Map<number, PooledTileVisual>();

  private readonly padGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 2, 0.30, GAME_CONFIG.TILE_DEPTH);
  private readonly rimGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 2 + 0.18, 0.14, GAME_CONFIG.TILE_DEPTH + 0.18);
  private readonly baseGeo = new THREE.CylinderGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 0.88, GAME_CONFIG.TILE_HALF_WIDTH * 0.42, 0.48, 6);
  private readonly rampGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 1.9, 0.18, GAME_CONFIG.TILE_DEPTH * 1.45);
  private readonly railGuardGeo = new THREE.BoxGeometry(0.16, 0.44, GAME_CONFIG.TILE_DEPTH);
  private readonly hoopGeo = new THREE.TorusGeometry(1.45, 0.14, 14, 32);
  private readonly hoopInnerGeo = new THREE.TorusGeometry(1.12, 0.06, 10, 28);
  private readonly barrierPillarGeo = new THREE.BoxGeometry(0.22, 2.2, 0.28);
  private readonly barrierBeamGeo = new THREE.BoxGeometry(1.35, 0.16, 0.14);
  private readonly glitchGeo = new THREE.OctahedronGeometry(0.46, 0);
  private readonly glitchRingGeo = new THREE.RingGeometry(0.68, 0.92, 24);
  private readonly rippleGeo = new THREE.RingGeometry(0.75, 1.05, 32);
  private readonly beamGeo = new THREE.CylinderGeometry(0.42, 0.72, 6.5, 10, 1, true);
  private readonly laneColors = [0x38bdf8, 0x818cf8, 0xc084fc, 0xf472b6, 0xfacc15];

  private readonly texPad = createPadTexture('#38bdf8', 'PAD');
  private readonly texSpring = createPadTexture('#facc15', 'SPRING');
  private readonly texRail = createPadTexture('#c084fc', 'RAIL');
  private readonly texSplit = createPadTexture('#f472b6', 'SPLIT');
  private readonly texMirror = createPadTexture('#22d3ee', 'SPLIT');

  constructor(private readonly scene: THREE.Scene, poolSize = 44) {
    for (let i = 0; i < poolSize; i++) {
      const group = new THREE.Group();

      const mainMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: this.texPad,
        emissive: 0x38bdf8,
        emissiveMap: this.texPad,
        emissiveIntensity: 1.15,
        roughness: 0.14,
        metalness: 0.65,
      });
      const mainMesh = new THREE.Mesh(this.padGeo, mainMat);
      mainMesh.position.y = -0.12;
      group.add(mainMesh);

      const rimMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.85,
      });
      const mainRim = new THREE.Mesh(this.rimGeo, rimMat);
      mainRim.position.y = -0.24;
      group.add(mainRim);

      // Sculpted 3D Metallic Pedestal Under-Bracket (gives every floating pad real 3D volume!)
      const baseMat = new THREE.MeshStandardMaterial({
        color: 0x0b1224,
        emissive: 0x1e293b,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.9,
      });
      const mainBase = new THREE.Mesh(this.baseGeo, baseMat);
      mainBase.position.y = -0.44;
      group.add(mainBase);

      // 3D Sloped Jump Launch Ramp for BOOST_SPRING
      const rampMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0xfacc15,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.8,
      });
      const rampMesh = new THREE.Mesh(this.rampGeo, rampMat);
      rampMesh.rotation.x = 0.34;
      rampMesh.visible = false;
      group.add(rampMesh);

      // 3D Raised Neon Guard Rails for SLIDE_RAIL sliders
      const guardMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xc084fc,
        emissiveIntensity: 1.35,
        roughness: 0.2,
        metalness: 0.75,
      });
      const railGuardL = new THREE.Mesh(this.railGuardGeo, guardMat);
      const railGuardR = new THREE.Mesh(this.railGuardGeo, guardMat);
      railGuardL.visible = false;
      railGuardR.visible = false;
      group.add(railGuardL, railGuardR);

      const mirrorMat = mainMat.clone();
      mirrorMat.map = this.texMirror;
      mirrorMat.emissiveMap = this.texMirror;
      mirrorMat.emissive.setHex(0x22d3ee);
      const mirrorMesh = new THREE.Mesh(this.padGeo, mirrorMat);
      mirrorMesh.position.y = -0.12;
      mirrorMesh.visible = false;
      group.add(mirrorMesh);

      const mirrorRim = new THREE.Mesh(this.rimGeo, new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      mirrorRim.position.y = -0.21;
      mirrorRim.visible = false;
      group.add(mirrorRim);

      // Double HDR Air Hoop for BOOST_SPRING
      const hoopMesh = new THREE.Mesh(
        this.hoopGeo,
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.95 })
      );
      hoopMesh.visible = false;
      group.add(hoopMesh);

      const hoopInner = new THREE.Mesh(
        this.hoopInnerGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
      );
      hoopInner.visible = false;
      group.add(hoopInner);

      // 3D Tall Crimson Laser Barrier Structure (unmistakable on-beat dodge obstacle!)
      const barrierGroup = new THREE.Group();
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0x1e1b2e,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.85,
        roughness: 0.25,
        metalness: 0.88,
      });
      const laserMat = new THREE.MeshBasicMaterial({ color: 0xff1e56 });
      const postL = new THREE.Mesh(this.barrierPillarGeo, pillarMat);
      postL.position.set(-0.62, 1.05, 0);
      const postR = new THREE.Mesh(this.barrierPillarGeo, pillarMat);
      postR.position.set(0.62, 1.05, 0);
      const beamLow = new THREE.Mesh(this.barrierBeamGeo, laserMat);
      beamLow.position.set(0, 0.72, 0);
      const beamHigh = new THREE.Mesh(this.barrierBeamGeo, laserMat);
      beamHigh.position.set(0, 1.55, 0);

      const glitchMat = new THREE.MeshStandardMaterial({
        color: 0xff1e56,
        emissive: 0xff1e56,
        emissiveIntensity: 1.8,
        roughness: 0.15,
        metalness: 0.6,
      });
      const glitchMesh = new THREE.Mesh(this.glitchGeo, glitchMat);
      glitchMesh.position.set(0, 1.14, 0);

      const glitchRing = new THREE.Mesh(
        this.glitchRingGeo,
        new THREE.MeshBasicMaterial({ color: 0xff1e56, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      glitchRing.rotation.x = -Math.PI * 0.5;
      glitchRing.position.set(0, 0.04, 0);

      barrierGroup.add(postL, postR, beamLow, beamHigh, glitchMesh, glitchRing);
      barrierGroup.visible = false;
      group.add(barrierGroup);

      // Expanding HDR Landing Shockwave Ring
      const rippleMesh = new THREE.Mesh(
        this.rippleGeo,
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      rippleMesh.rotation.x = -Math.PI * 0.5;
      rippleMesh.position.y = 0.04;
      rippleMesh.visible = false;
      group.add(rippleMesh);

      // Vertical 3D Piano-Key Light Beam (shoots skyward when the player strikes the note!)
      const beamMesh = new THREE.Mesh(
        this.beamGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      beamMesh.position.y = 3.25;
      beamMesh.visible = false;
      group.add(beamMesh);

      group.visible = false;
      this.scene.add(group);
      this.pool.push({
        group,
        mainMesh,
        mainRim,
        mainBase,
        rampMesh,
        railGuardL,
        railGuardR,
        mirrorMesh,
        mirrorRim,
        hoopMesh,
        hoopInner,
        barrierGroup,
        glitchMesh,
        glitchRing,
        rippleMesh,
        beamMesh,
        rippleLife: 0,
        hitBounce: 0,
        inUse: false,
        nodeIndex: -1,
      });
    }
  }

  reset(): void {
    for (const item of this.pool) {
      item.inUse = false;
      item.nodeIndex = -1;
      item.rippleLife = 0;
      item.hitBounce = 0;
      item.rippleMesh.visible = false;
      item.beamMesh.visible = false;
      item.group.visible = false;
    }
    this.activeMap.clear();
  }

  syncVisibleWindow(
    nodes: readonly BeatNode[],
    ballZ: number,
    accentHex: number,
    secondaryHex: number,
    feverActive: boolean
  ): void {
    const minZ = ballZ - 66;
    const maxZ = ballZ + 9;

    for (const [idx, vis] of this.activeMap.entries()) {
      const n = nodes[idx];
      if (!n || n.zPos > maxZ || n.zPos < minZ) {
        vis.inUse = false;
        vis.nodeIndex = -1;
        vis.rippleLife = 0;
        vis.rippleMesh.visible = false;
        vis.beamMesh.visible = false;
        vis.group.visible = false;
        this.activeMap.delete(idx);
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.zPos > maxZ || n.zPos < minZ) continue;
      let vis = this.activeMap.get(i);
      if (!vis) {
        vis = this.acquire();
        if (!vis) break;
        vis.nodeIndex = i;
        this.activeMap.set(i, vis);
        const nextNode = i + 1 < nodes.length ? nodes[i + 1] : null;
        this.configureTile(vis, n, nextNode, accentHex, secondaryHex, feverActive);
      } else {
        if (vis.barrierGroup.visible) {
          vis.glitchMesh.rotation.y += 0.09;
          vis.glitchMesh.rotation.x += 0.05;
          vis.glitchRing.rotation.z -= 0.07;
        }
        if (vis.hoopMesh.visible) {
          vis.hoopMesh.rotation.z += 0.05;
          vis.hoopInner.rotation.z -= 0.08;
        }
        if (vis.hitBounce > 0) {
          vis.hitBounce = Math.max(0, vis.hitBounce - 0.08);
          vis.mainMesh.position.y = -0.14 - vis.hitBounce * 0.28;
          vis.mainRim.position.y = -0.24 - vis.hitBounce * 0.28;
          vis.mainBase.position.y = -0.44 - vis.hitBounce * 0.28;
        }
        if (vis.rippleLife > 0) {
          vis.rippleLife = Math.max(0, vis.rippleLife - 0.045);
          const p = 1 - vis.rippleLife;
          vis.rippleMesh.scale.setScalar(1 + p * 2.4);
          (vis.rippleMesh.material as THREE.MeshBasicMaterial).opacity = vis.rippleLife * 0.95;
          vis.beamMesh.scale.set(1 + p * 0.55, 0.4 + p * 1.1, 1 + p * 0.55);
          (vis.beamMesh.material as THREE.MeshBasicMaterial).opacity = vis.rippleLife * 0.45;
          if (vis.rippleLife <= 0) {
            vis.rippleMesh.visible = false;
            vis.beamMesh.visible = false;
          }
        }
      }
    }
  }

  triggerHitAnimation(nodeIndex: number, grade: 'PERFECT' | 'GREAT' | 'SPARK_SAVE' | 'MISS'): void {
    const vis = this.activeMap.get(nodeIndex);
    if (!vis) return;
    vis.hitBounce = grade === 'PERFECT' ? 1.0 : 0.65;
    const mat = vis.mainMesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = grade === 'PERFECT' ? 3.2 : 2.1;

    // Fire expanding HDR shockwave ring on tile surface!
    const ringColor =
      grade === 'PERFECT' ? 0x38bdf8 : grade === 'SPARK_SAVE' ? 0xfacc15 : grade === 'GREAT' ? 0xe879f9 : 0xf43f5e;
    vis.rippleMesh.position.set(vis.mainMesh.position.x, 0.04, 0);
    vis.rippleMesh.scale.setScalar(1);
    (vis.rippleMesh.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
    (vis.rippleMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    vis.rippleMesh.visible = true;
    vis.beamMesh.position.set(vis.mainMesh.position.x, 3.25, 0);
    vis.beamMesh.scale.set(1, 0.5, 1);
    (vis.beamMesh.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
    (vis.beamMesh.material as THREE.MeshBasicMaterial).opacity = grade === 'MISS' ? 0 : 0.48;
    vis.beamMesh.visible = grade !== 'MISS';
    vis.rippleLife = 1.0;
  }

  private acquire(): PooledTileVisual | undefined {
    const free = this.pool.find((p) => !p.inUse);
    if (free) {
      free.inUse = true;
      free.group.visible = true;
    }
    return free;
  }

  private configureTile(
    vis: PooledTileVisual,
    node: BeatNode,
    nextNode: BeatNode | null,
    accentHex: number,
    secondaryHex: number,
    feverActive: boolean
  ): void {
    vis.group.position.set(0, 0, node.zPos);
    vis.hitBounce = 0;
    vis.rippleLife = 0;
    vis.rippleMesh.visible = false;
    vis.beamMesh.visible = false;

    let zScale = 1;
    let zOffset = 0;
    if (node.isRail && nextNode && nextNode.isRail) {
      const span = Math.max(GAME_CONFIG.TILE_DEPTH, Math.abs(nextNode.zPos - node.zPos));
      zScale = Math.min(6.5, span / GAME_CONFIG.TILE_DEPTH + 0.4);
      zOffset = -span * 0.42;
    } else if (node.isRail) {
      zScale = 2.6;
    }
    vis.mainMesh.position.set(node.xPos, -0.14, zOffset);
    vis.mainMesh.scale.set(1, 1, zScale);
    vis.mainRim.position.set(node.xPos, -0.24, zOffset);
    vis.mainRim.scale.set(1, 1, zScale);
    vis.mainBase.position.set(node.xPos, -0.44, zOffset);
    vis.mainBase.scale.set(1, 1, Math.min(2.2, zScale * 0.7));

    if (node.isRail) {
      vis.railGuardL.visible = true;
      vis.railGuardR.visible = true;
      vis.railGuardL.position.set(node.xPos - GAME_CONFIG.TILE_HALF_WIDTH + 0.06, 0.12, zOffset);
      vis.railGuardR.position.set(node.xPos + GAME_CONFIG.TILE_HALF_WIDTH - 0.06, 0.12, zOffset);
      vis.railGuardL.scale.set(1, 1, zScale);
      vis.railGuardR.scale.set(1, 1, zScale);
    } else {
      vis.railGuardL.visible = false;
      vis.railGuardR.visible = false;
    }

    // Color-code 5 musical piano lanes from left (low Cyan) to right (high Gold)
    const laneIdx = Math.max(0, Math.min(4, Math.round(((node.xPos + 2.3) / 4.6) * 4)));
    const laneColor = this.laneColors[laneIdx] ?? accentHex;
    const baseColor = feverActive
      ? 0xfacc15
      : node.isSpring
        ? 0xfacc15
        : node.isMirrorSplit
          ? 0xf472b6
          : node.isRail
            ? secondaryHex
            : laneColor;

    const tex = node.isSpring
      ? this.texSpring
      : node.isMirrorSplit
        ? this.texSplit
        : node.isRail
          ? this.texRail
          : this.texPad;

    const mat = vis.mainMesh.material as THREE.MeshStandardMaterial;
    mat.map = tex;
    mat.emissiveMap = tex;
    mat.emissive.setHex(baseColor);
    mat.emissiveIntensity = feverActive ? 1.45 : node.isSpring ? 1.4 : 0.95;
    (vis.mainRim.material as THREE.MeshStandardMaterial).emissive.setHex(baseColor);
    (vis.railGuardL.material as THREE.MeshStandardMaterial).emissive.setHex(baseColor);

    if (node.isMirrorSplit) {
      vis.mirrorMesh.visible = true;
      vis.mirrorRim.visible = true;
      vis.mirrorMesh.position.set(-node.xPos, -0.12, 0);
      vis.mirrorRim.position.set(-node.xPos, -0.21, 0);
    } else {
      vis.mirrorMesh.visible = false;
      vis.mirrorRim.visible = false;
    }

    if (node.isSpring) {
      vis.rampMesh.visible = true;
      vis.rampMesh.position.set(node.xPos, 0.24, -0.22);
      vis.hoopMesh.visible = true;
      vis.hoopInner.visible = true;
      const midZ = nextNode ? (nextNode.zPos - node.zPos) * 0.5 : -3.5;
      const midX = nextNode ? (node.xPos + nextNode.xPos) * 0.5 : node.xPos;
      vis.hoopMesh.position.set(midX, 2.75, midZ);
      vis.hoopInner.position.set(midX, 2.75, midZ);
    } else {
      vis.rampMesh.visible = false;
      vis.hoopMesh.visible = false;
      vis.hoopInner.visible = false;
    }

    if (node.glitchX !== null) {
      vis.barrierGroup.visible = true;
      vis.barrierGroup.position.set(node.glitchX, 0, 0);
    } else {
      vis.barrierGroup.visible = false;
    }
  }
}
