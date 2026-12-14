import { signal } from '@angular/core';
import {
  Box3, DirectionalLight, Group, HemisphereLight, Plane, Ray, Raycaster, Vector2, Vector3,
  type Camera, type Scene,
} from 'three';
import type { ArItem } from '../ar-item';
import { disposeModel, loadFurniture } from '../furniture';
import { FurnitureGestures } from './furniture-gestures';

const gapMeters = 0.2;

interface Piece {
  model?: Group;
  placed: boolean;
}

export class CameraFurniture {
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly loading = signal(0);
  readonly scanning = signal(true);
  readonly failed = signal(false);

  private readonly pieces = new Map<string, Piece>();
  private readonly visible = new Group();
  private readonly gestures: FurnitureGestures;
  private readonly light = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly ray = new Raycaster();
  private readonly floor = new Plane(new Vector3(0, 1, 0));
  private readonly center = new Vector2();
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly loadModel = loadFurniture,
  ) {
    this.light.position.set(2, 4, 3);
    scene.add(this.visible, this.light, this.ambient);
    this.gestures = new FurnitureGestures(canvas, camera, this.visible);
  }

  async toggle(item: ArItem): Promise<void> {
    if (this.disposed) return;
    const id = item.id;
    this.failed.set(false);
    const selected = new Set(this.selected());
    const cached = this.pieces.get(id);
    if (selected.delete(id)) {
      this.gestures.cancel();
      if (cached?.model) this.visible.remove(cached.model);
      this.selected.set(selected);
      return;
    }

    this.selected.set(selected.add(id));
    if (cached) {
      if (cached.placed && cached.model) this.visible.add(cached.model);
      return;
    }

    const piece: Piece = { placed: false };
    this.pieces.set(id, piece);
    this.loading.update((count) => count + 1);
    try {
      const model = await this.loadModel(item);
      if (this.disposed) disposeModel(model);
      else piece.model = model;
    } catch {
      this.pieces.delete(id);
      const ids = new Set(this.selected());
      if (!this.disposed && ids.delete(id)) {
        this.selected.set(ids);
        this.failed.set(true);
      }
    } finally {
      this.loading.update((count) => count - 1);
    }
  }

  // 8th Wall tracks a single floor at Y=0. Only newly requested furniture
  // follows the camera's centre ray, and only until its first placement.
  update(tracking: boolean): void {
    if (this.disposed) return;
    if (!tracking) {
      this.gestures.cancel();
      this.scanning.set(true);
      return;
    }
    for (const id of this.selected()) {
      const piece = this.pieces.get(id);
      if (!piece?.model || piece.placed) continue;
      this.camera.updateMatrixWorld();
      this.ray.setFromCamera(this.center, this.camera);
      const point = this.ray.ray.intersectPlane(this.floor, new Vector3());
      if (!point || this.ray.ray.direction.y > -0.25 || this.camera.position.y <= 0) {
        this.scanning.set(true);
        return;
      }
      this.place(piece.model, point);
      piece.placed = true;
    }
    this.scanning.set(false);
  }

  private place(model: Group, point: Vector3): void {
    model.rotation.y = Math.atan2(this.camera.position.x - point.x, this.camera.position.z - point.z);
    const halfSize = new Box3().setFromObject(model).getSize(new Vector3()).multiplyScalar(0.5);
    const occupied = this.visible.children.map((object) =>
      new Box3().setFromObject(object).expandByVector(halfSize),
    );
    model.position.copy(occupied.some((box) => box.containsPoint(point))
      ? this.freeSpot(point, model.rotation.y, halfSize.y, occupied)
      : point);
    this.visible.add(model);
  }

  // Prefer a slot to either side of the view. In portrait those can be offscreen,
  // so also try staggered positions in front of and behind the first piece.
  private freeSpot(point: Vector3, yaw: number, midHeight: number, occupied: Box3[]): Vector3 {
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const front = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const options = [right, right.clone().negate()];
    for (const side of options.slice()) {
      options.push(side.clone().add(front).normalize(), side.clone().sub(front).normalize());
    }
    options.push(front, front.clone().negate());

    let best = point;
    let bestScore = Infinity;
    for (const direction of options) {
      const ray = new Ray(point.clone(), direction);
      for (let i = 0; i < occupied.length; i++) {
        const obstacle = occupied.find((box) => box.containsPoint(ray.origin));
        if (!obstacle) break;
        const edge = ray.intersectBox(obstacle, new Vector3());
        if (!edge) break;
        ray.origin.copy(edge).addScaledVector(direction, gapMeters);
      }
      const screen = ray.origin.clone().setY(midHeight).project(this.camera);
      const onScreen = Math.abs(screen.x) < 0.85 && Math.abs(screen.y) < 0.85 && Math.abs(screen.z) <= 1;
      const distance = ray.origin.distanceTo(point);
      const score = onScreen ? distance / (1 + Math.abs(screen.x)) : Infinity;
      if (score < bestScore || best === point) {
        bestScore = score;
        best = ray.origin;
      }
    }
    return best;
  }

  dispose(): void {
    this.disposed = true;
    this.gestures.dispose();
    this.scene.remove(this.visible, this.light, this.ambient);
    for (const piece of this.pieces.values()) {
      if (piece.model) disposeModel(piece.model);
    }
    this.pieces.clear();
    this.visible.clear();
  }
}
