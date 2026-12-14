import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { SurfaceHit, XrEngine } from './xr-engine';

const sampleIntervalMs = 100;
const requiredSamples = 4;
const fallbackDelayMs = 1200;
const heightTolerance = 0.04;
const cameraTolerance = 0.12;
const maxGroundDistance = 6;

export class GroundTracker {
  private readonly ray = new Raycaster();
  private readonly center = new Vector2();
  private readonly heights: number[] = [];
  private lastSample = -Infinity;
  private cameraHeight = 0;
  private stableSince = 0;

  constructor(private readonly controller: Pick<XrEngine['XrController'], 'hitTest'>) {}

  reset(): void {
    this.heights.length = 0;
    this.lastSample = -Infinity;
  }

  locate(camera: Camera, now: number): Vector3 | undefined {
    if (now - this.lastSample < sampleIntervalMs) return;
    camera.updateMatrixWorld();
    this.ray.setFromCamera(this.center, camera);
    const { origin, direction } = this.ray.ray;
    if (!(origin.y > 0 && direction.y <= -0.25 && -origin.y / direction.y <= maxGroundDistance)) {
      this.reset();
      return;
    }

    if (now - this.lastSample > 3 * sampleIntervalMs ||
        Math.abs(origin.y - this.cameraHeight) > cameraTolerance) {
      this.heights.length = 0;
      this.stableSince = now;
      this.cameraHeight = origin.y;
    }
    this.lastSample = now;

    const hits = this.controller.hitTest(0.5, 0.5, [
      'DETECTED_SURFACE', 'ESTIMATED_SURFACE', 'FEATURE_POINT',
    ]);
    const height = this.surfaceHeight(hits, origin.y, direction.y);
    if (height !== undefined) {
      if (this.heights.length && Math.abs(height - this.heights[0]) > heightTolerance) {
        this.heights.length = 0;
      }
      this.heights.push(height);
      if (this.heights.length < requiredSamples) return;
      const mean = this.heights.reduce((sum, y) => sum + y, 0) / this.heights.length;
      return this.ray.ray.at((mean - origin.y) / direction.y, new Vector3());
    }

    this.heights.length = 0;
    // On textureless floors XR8 can expose only its absolute-scale ground plane.
    // Allow it to settle, and never substitute it for a reported wall.
    if (hits.some((hit) => hit.type === 'DETECTED_SURFACE' || hit.type === 'ESTIMATED_SURFACE')) {
      this.stableSince = now;
      return;
    }
    if (now - this.stableSince < fallbackDelayMs) return;
    return this.ray.ray.at(-origin.y / direction.y, new Vector3());
  }

  private surfaceHeight(hits: SurfaceHit[], cameraY: number, directionY: number): number | undefined {
    let feature: number | undefined;
    let estimate: number | undefined;
    for (const { type, position, rotation } of hits) {
      const y = position.y;
      if (!Number.isFinite(y) || y >= cameraY || (y - cameraY) / directionY > maxGroundDistance) continue;
      if (type === 'FEATURE_POINT') {
        // A point on a chair or a wall is not evidence of a new floor.
        if (Math.abs(y) <= heightTolerance) feature ??= y;
      } else if (type === 'DETECTED_SURFACE' || type === 'ESTIMATED_SURFACE') {
        const normalY = 1 - 2 * (rotation.x ** 2 + rotation.z ** 2);
        if (!Number.isFinite(normalY) || normalY < 0.9) continue;
        if (type === 'DETECTED_SURFACE') return y;
        estimate ??= y;
      }
    }
    return estimate ?? feature;
  }
}
