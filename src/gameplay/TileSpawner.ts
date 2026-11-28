import * as THREE from 'three';
import { GAME_CONFIG } from '../config/gameConfig';
import type { BeatNode } from './BouncePhysics';

export interface PooledTileVisual {
  group: THREE.Group;
  mainMesh: THREE.Mesh;
  mirrorMesh: THREE.Mesh;
  hoopMesh: THREE.Mesh;
  glitchMesh: THREE.Mesh;
  inUse: boolean;
  nodeIndex: number;
}

export class TileSpawner {
  private readonly pool: PooledTileVisual[] = [];
  private readonly activeMap = new Map<number, PooledTileVisual>();

  private readonly padGeo = new THREE.BoxGeometry(GAME_CONFIG.TILE_HALF_WIDTH * 2, 0.22, GAME_CONFIG.TILE_DEPTH);
  private readonly hoopGeo = new THREE.TorusGeometry(0.95, 0.08, 10, 28);
  private readonly glitchGeo = new THREE.OctahedronGeometry(0.46, 0);

  constructor(private readonly scene: THREE.Scene, poolSize = 42) {
    for (let i = 0; i < poolSize; i++) {
      const group = new THREE.Group();
      const mainMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.35,
      });
      const mainMesh = new THREE.Mesh(this.padGeo, mainMat);
      mainMesh.position.y = -0.11;
      group.add(mainMesh);

      const mirrorMesh = new THREE.Mesh(this.padGeo, mainMat.clone());
      mirrorMesh.position.y = -0.11;
      mirrorMesh.visible = false;
      group.add(mirrorMesh);

      const hoopMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.9,
      });
      const hoopMesh = new THREE.Mesh(this.hoopGeo, hoopMat);
      hoopMesh.position.set(0, 2.35, -3.2);
      hoopMesh.visible = false;
      group.add(hoopMesh);

      const glitchMat = new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      const glitchMesh = new THREE.Mesh(this.glitchGeo, glitchMat);
      glitchMesh.position.y = 0.42;
      glitchMesh.visible = false;
      group.add(glitchMesh);

      group.visible = false;
      this.scene.add(group);
      this.pool.push({
        group,
        mainMesh,
        mirrorMesh,
        hoopMesh,
        glitchMesh,
        inUse: false,
        nodeIndex: -1,
      });
    }
  }

  reset(): void {
    for (const item of this.pool) {
      item.inUse = false;
      item.nodeIndex = -1;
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
    const minZ = ballZ - 58;
    const maxZ = ballZ + 8;

    // Recycle passed tiles
    for (const [idx, vis] of this.activeMap.entries()) {
      const n = nodes[idx];
      if (!n || n.zPos > maxZ || n.zPos < minZ) {
        vis.inUse = false;
        vis.nodeIndex = -1;
        vis.group.visible = false;
        this.activeMap.delete(idx);
      }
    }

    // Activate upcoming tiles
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
        if (vis.glitchMesh.visible) vis.glitchMesh.rotation.y += 0.08;
        if (vis.hoopMesh.visible) vis.hoopMesh.rotation.z += 0.05;
      }
    }
  }

  triggerHitAnimation(nodeIndex: number, grade: 'PERFECT' | 'GREAT' | 'SPARK_SAVE' | 'MISS'): void {
    const vis = this.activeMap.get(nodeIndex);
    if (!vis) return;
    vis.mainMesh.position.y = grade === 'PERFECT' ? -0.34 : -0.22;
    const mat = vis.mainMesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = grade === 'PERFECT' ? 2.6 : 1.7;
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
    vis.mainMesh.position.set(node.xPos, -0.11, 0);
    vis.mainMesh.scale.set(1, 1, node.isRail ? 3.4 : 1);

    const baseColor = feverActive
      ? 0xfbbf24
      : node.isSpring
        ? 0xfacc15
        : node.isMirrorSplit
          ? 0xec4899
          : node.isRail
            ? secondaryHex
            : accentHex;

    const mat = vis.mainMesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(baseColor);
    mat.emissive.setHex(baseColor);
    mat.emissiveIntensity = node.isSpring ? 1.5 : 0.9;

    // Symmetrical twin pad for MIRROR_SPLIT!
    if (node.isMirrorSplit) {
      vis.mirrorMesh.visible = true;
      vis.mirrorMesh.position.set(-node.xPos, -0.11, 0);
      const mMat = vis.mirrorMesh.material as THREE.MeshStandardMaterial;
      mMat.color.setHex(0x22d3ee);
      mMat.emissive.setHex(0x06b6d4);
      mMat.emissiveIntensity = 1.1;
    } else {
      vis.mirrorMesh.visible = false;
    }

    // Floating Air Hoop after BOOST_SPRING!
    if (node.isSpring) {
      vis.hoopMesh.visible = true;
      vis.hoopMesh.position.set(node.xPos, 2.5, -3.5);
    } else {
      vis.hoopMesh.visible = false;
    }

    // Red Spike Glitch hazard beside the real tile!
    if (node.glitchX !== null) {
      vis.glitchMesh.visible = true;
      vis.glitchMesh.position.set(node.glitchX, 0.42, 0);
    } else {
      vis.glitchMesh.visible = false;
    }
  }
}
