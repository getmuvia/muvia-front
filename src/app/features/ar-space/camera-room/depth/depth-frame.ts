import { Vector3, type Camera } from 'three';
import type { WorldPoint } from '../xr-engine';
import { depthSize } from './depth-model';

// A map belongs to one camera pose. Reusing it across a fast pan cuts holes in the furniture.
export const maxFrameAgeMs = 450;

export class DepthFrame {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  private readonly position;
  private readonly rotation;
  private readonly samples: { index: number; z: number }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    camera: Camera,
    readonly time: number,
    points: readonly WorldPoint[],
  ) {
    const scale = depthSize / Math.max(canvas.width, canvas.height);
    this.width = Math.round(canvas.width * scale);
    this.height = Math.round(canvas.height * scale);
    this.left = Math.floor((depthSize - this.width) / 2);
    this.top = Math.floor((depthSize - this.height) / 2);
    this.position = camera.position.clone();
    this.rotation = camera.quaternion.clone();

    camera.updateMatrixWorld();
    const view = new Vector3();
    const stride = Math.max(1, Math.ceil(points.length / 96));
    for (let i = 0; i < points.length; i += stride) {
      const point = points[i];
      if (point.confidence <= 0) continue;
      view.copy(point.position).applyMatrix4(camera.matrixWorldInverse);
      const z = -view.z;
      if (z < 0.25 || z > 8) continue;
      view.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(view.x) >= 1 || Math.abs(view.y) >= 1) continue;
      const x = this.left + Math.floor((view.x + 1) * this.width / 2);
      const y = this.top + Math.floor((1 - view.y) * this.height / 2);
      this.samples.push({ index: y * depthSize + x, z });
    }
  }

  matches(camera: Camera, now: number): boolean {
    return now - this.time <= maxFrameAgeMs &&
      this.position.distanceToSquared(camera.position) < 0.08 ** 2 &&
      this.rotation.angleTo(camera.quaternion) < 0.07;
  }

  // Hypersim predicts optical-axis Z in meters. Match its scale to stable XR8 landmarks.
  scale(meters: Float32Array, previous: number): number {
    const ratios = this.samples.map(({ index, z }) => z / meters[index])
      .filter((ratio) => ratio >= 0.45 && ratio <= 2)
      .sort((a, b) => a - b);
    if (ratios.length < 6) return previous;
    const median = ratios[Math.floor(ratios.length / 2)];
    const consistent = ratios.filter((ratio) => Math.abs(ratio - median) < median * 0.2);
    return consistent.length >= ratios.length * 0.6 ? previous + (median - previous) * 0.25 : previous;
  }
}
