import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import type { BeatNode } from './BouncePhysics';

const CUE_WHITE = new THREE.Color(0xf7fdff);

export interface PooledTileVisual {
  group: THREE.Group;
  mainMesh: THREE.Mesh;
  mainRim: THREE.Mesh;
  mirrorMesh: THREE.Mesh;
  mirrorRim: THREE.Mesh;
  hoopMesh: THREE.Mesh;
  hoopInner: THREE.Mesh;
  glitchMesh: THREE.Mesh;
  glitchRing: THREE.Mesh;
  rippleMesh: THREE.Mesh;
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

  private readonly padGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 2, 0.24, GAME_CONFIG.TILE_DEPTH);
  private readonly rimGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 2 + 0.12, 0.08, GAME_CONFIG.TILE_DEPTH + 0.12);
  private readonly hoopGeo = new THREE.TorusGeometry(1.1, 0.09, 12, 36);
  private readonly hoopInnerGeo = new THREE.TorusGeometry(0.85, 0.04, 10, 32);
  private readonly glitchGeo = new THREE.OctahedronGeometry(0.52, 0);
  private readonly glitchRingGeo = new THREE.RingGeometry(0.58, 0.74, 24);
  private readonly rippleGeo = new THREE.RingGeometry(0.75, 1.05, 32);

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

      const rimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const mainRim = new THREE.Mesh(this.rimGeo, rimMat);
      mainRim.position.y = -0.21;
      group.add(mainRim);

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

      // Crimson Glitch Hazard + Warning Ring
      const glitchMat = new THREE.MeshStandardMaterial({
        color: 0xff1e56,
        emissive: 0xff1e56,
        emissiveIntensity: 2.2,
        roughness: 0.15,
        metalness: 0.5,
      });
      const glitchMesh = new THREE.Mesh(this.glitchGeo, glitchMat);
      glitchMesh.position.y = 0.48;
      glitchMesh.visible = false;
      group.add(glitchMesh);

      const glitchRing = new THREE.Mesh(
        this.glitchRingGeo,
        new THREE.MeshBasicMaterial({ color: 0xff1e56, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      glitchRing.rotation.x = -Math.PI * 0.5;
      glitchRing.position.y = 0.04;
      glitchRing.visible = false;
      group.add(glitchRing);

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

      group.visible = false;
      this.scene.add(group);
      this.pool.push({
        group,
        mainMesh,
        mainRim,
        mirrorMesh,
        mirrorRim,
        hoopMesh,
        hoopInner,
        glitchMesh,
        glitchRing,
        rippleMesh,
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
      item.group.visible = false;
    }
    this.activeMap.clear();
  }

  syncVisibleWindow(
    nodes: readonly BeatNode[],
    ballZ: number,
    accentHex: number,
    secondaryHex: number,
    feverActive: boolean,
    cueIndex: number,
    beatProgress: number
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
        this.configureTile(vis, n, accentHex, secondaryHex, feverActive);
      } else {
        if (vis.glitchMesh.visible) {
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
          vis.mainMesh.position.y = -0.12 - vis.hitBounce * 0.28;
          vis.mainRim.position.y = -0.21 - vis.hitBounce * 0.28;
        }
        if (vis.rippleLife > 0) {
          vis.rippleLife = Math.max(0, vis.rippleLife - 0.045);
          const p = 1 - vis.rippleLife;
          vis.rippleMesh.scale.setScalar(1 + p * 2.4);
          (vis.rippleMesh.material as THREE.MeshBasicMaterial).opacity = vis.rippleLife * 0.95;
          if (vis.rippleLife <= 0) vis.rippleMesh.visible = false;
        }
      }

      const baseColor = feverActive || n.isSpring ? 0xfacc15 : n.isMirrorSplit ? 0xf472b6 : n.isRail ? secondaryHex : accentHex;
      const baseEmission = feverActive ? 1.85 : n.isSpring ? 1.75 : 1.25;
      const cueStrength = i === cueIndex && !n.judged ? 0.36 + Math.max(0, Math.min(1, beatProgress)) * 0.48 : 0;
      const rim = vis.mainRim.material as THREE.MeshBasicMaterial;
      rim.color.setHex(baseColor);
      if (cueStrength) rim.color.lerp(CUE_WHITE, cueStrength);
      const pad = vis.mainMesh.material as THREE.MeshStandardMaterial;
      pad.emissiveIntensity = baseEmission + cueStrength * 0.42 + vis.hitBounce * 1.3;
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
    accentHex: number,
    secondaryHex: number,
    feverActive: boolean
  ): void {
    vis.group.position.set(0, 0, node.zPos);
    vis.hitBounce = 0;
    vis.rippleLife = 0;
    vis.rippleMesh.visible = false;

    const zScale = node.isRail ? 3.4 : 1;
    vis.mainMesh.position.set(node.xPos, -0.12, 0);
    vis.mainMesh.scale.set(1, 1, zScale);
    vis.mainRim.position.set(node.xPos, -0.21, 0);
    vis.mainRim.scale.set(1, 1, zScale);

    const baseColor = feverActive
      ? 0xfacc15
      : node.isSpring
        ? 0xfacc15
        : node.isMirrorSplit
          ? 0xf472b6
          : node.isRail
            ? secondaryHex
            : accentHex;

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
    mat.emissiveIntensity = feverActive ? 1.85 : node.isSpring ? 1.75 : 1.25;
    (vis.mainRim.material as THREE.MeshBasicMaterial).color.setHex(baseColor);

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
      vis.hoopMesh.visible = true;
      vis.hoopInner.visible = true;
      vis.hoopMesh.position.set(node.xPos, 2.55, -3.5);
      vis.hoopInner.position.set(node.xPos, 2.55, -3.5);
    } else {
      vis.hoopMesh.visible = false;
      vis.hoopInner.visible = false;
    }

    if (node.glitchX !== null) {
      vis.glitchMesh.visible = true;
      vis.glitchRing.visible = true;
      vis.glitchMesh.position.set(node.glitchX, 0.5, 0);
      vis.glitchRing.position.set(node.glitchX, 0.04, 0);
    } else {
      vis.glitchMesh.visible = false;
      vis.glitchRing.visible = false;
    }
  }
}
