import * as THREE from 'three';

export class CameraController {
  private baseFov = 58;
  private pulseFov = 0;
  private shakeMag = 0;
  private currentX = 0;
  private currentY = 4.1;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  triggerBeatPulse(intensity = 1): void {
    this.pulseFov = Math.min(6.5, this.pulseFov + 2.8 * intensity);
  }

  triggerShake(amount = 0.35): void {
    this.shakeMag = Math.max(this.shakeMag, amount);
  }

  update(
    dtSec: number,
    ballX: number,
    ballY: number,
    ballZ: number,
    feverActive: boolean,
    isLobby: boolean
  ): void {
    if (isLobby) {
      const t = performance.now() * 0.0006;
      this.camera.position.set(Math.sin(t) * 1.4, 3.8 + Math.cos(t * 1.3) * 0.25, 7.6);
      this.camera.lookAt(0, 0.5, -10);
      return;
    }

    const smooth = Math.min(1, dtSec * 9.5);
    const targetX = ballX * 0.36;
    const targetY = 4.05 + Math.min(2.4, ballY * 0.32);

    this.currentX += (targetX - this.currentX) * smooth;
    this.currentY += (targetY - this.currentY) * smooth;

    // Decay beat FOV kick & impact shake
    this.pulseFov = Math.max(0, this.pulseFov - dtSec * 14);
    this.shakeMag = Math.max(0, this.shakeMag - dtSec * 1.8);

    const shakeX = this.shakeMag > 0.005 ? (Math.random() - 0.5) * this.shakeMag : 0;
    const shakeY = this.shakeMag > 0.005 ? (Math.random() - 0.5) * this.shakeMag : 0;

    // Framing keeps the ball comfortably above the 160px bottom swipe zone
    this.camera.position.set(this.currentX + shakeX, this.currentY + shakeY, ballZ + 7.4);
    this.camera.lookAt(this.currentX * 0.55, 0.35 + ballY * 0.14, ballZ - 9.2);

    const targetFov = this.baseFov + (feverActive ? 4.5 : 0) + this.pulseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dtSec * 14);
      this.camera.updateProjectionMatrix();
    }
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.3, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }
}
