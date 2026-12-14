import { signal } from '@angular/core';
import { MathUtils } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { FurnitureModel } from './furniture';

// One set of corner marks follows the active model's local axes and base pivot.
function selectionMarker(): LineSegments2 {
  const segments: number[] = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        segments.push(x, y, z, x * 0.75, y, z);
        segments.push(x, y, z, x, y * 0.75, z);
        segments.push(x, y, z, x, y, z * 0.75);
      }
    }
  }
  const color = getComputedStyle(document.documentElement).getPropertyValue('--color-action').trim();
  const marker = new LineSegments2(
    new LineSegmentsGeometry().setPositions(segments),
    new LineMaterial({
      color,
      linewidth: window.devicePixelRatio,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  // Keep the corners readable when another piece partly obscures the selection.
  marker.renderOrder = Infinity;
  // A marker must never intercept a pick on the model behind it.
  marker.raycast = () => {};
  return marker;
}

export class FurnitureEditor {
  readonly active = signal<FurnitureModel | null>(null);
  readonly heightCm = signal(0);
  readonly scalePercent = signal(100);
  readonly minHeightCm = -100;
  readonly maxHeightCm = 200;
  private readonly marker = selectionMarker();

  select(model: FurnitureModel | null): void {
    if (model === this.active()) return;
    this.marker.removeFromParent();
    this.active.set(model);
    if (!model) return;
    this.marker.scale.copy(model.size).multiplyScalar(0.5);
    this.marker.position.y = this.marker.scale.y;
    model.add(this.marker);
    this.heightCm.set(Math.round((model.position.y - model.groundY) * 100));
    this.scalePercent.set(Math.round(model.scale.x * 100));
  }

  setHeight(value: number): void {
    const model = this.active();
    if (!model || !Number.isFinite(value)) return;
    const cm = MathUtils.clamp(Math.round(value), this.minHeightCm, this.maxHeightCm);
    model.position.y = model.groundY + cm / 100;
    this.heightCm.set(cm);
  }

  setScale(factor: number): void {
    const model = this.active();
    if (!model || !Number.isFinite(factor)) return;
    const scale = MathUtils.clamp(factor, 0.1, 3);
    model.scale.setScalar(scale);
    this.scalePercent.set(Math.round(scale * 100));
  }

  dispose(): void {
    this.select(null);
    this.marker.geometry.dispose();
    this.marker.material.dispose();
  }
}
