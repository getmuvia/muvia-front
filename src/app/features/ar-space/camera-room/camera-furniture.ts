import { signal } from '@angular/core';
import {
  Box3, DirectionalLight, Group, HemisphereLight, Ray, Vector3,
  type Camera, type Scene,
} from 'three';
import type { ArItem } from '../ar-item';
import { disposeModel, FurnitureModel, loadFurniture } from '../furniture';
import { FurnitureEditor } from '../furniture-editor';
import { FurnitureGestures } from '../furniture-gestures';
import type { GroundTracker } from './ground-tracker';

const gapMeters = 0.2;

interface Piece {
  model?: FurnitureModel;
  placed: boolean;
}

export class CameraFurniture {
  readonly included = signal<ReadonlySet<string>>(new Set());
  readonly editor = new FurnitureEditor();
  readonly loading = signal(0);
  readonly scanning = signal(true);
  readonly failed = signal(false);

  private readonly pieces = new Map<string, Piece>();
  private readonly visible = new Group();
  private readonly gestures: FurnitureGestures;
  private readonly light = new DirectionalLight();
  private readonly ambient = new HemisphereLight();
  private readonly pending = new Set<FurnitureModel>();
  private requestedId?: string;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly ground: GroundTracker,
    private readonly loadModel = loadFurniture,
  ) {
    this.light.position.set(2, 4, 3);
    scene.add(this.visible, this.light, this.ambient);
    this.gestures = new FurnitureGestures(canvas, camera, this.visible, this.editor);
  }

  async toggle(item: ArItem): Promise<void> {
    if (this.disposed) return;
    const id = item.id;
    this.failed.set(false);
    const included = new Set(this.included());
    const cached = this.pieces.get(id);
    this.gestures.cancel();
    if (included.has(id)) {
      this.requestedId = undefined;
      if (cached?.model?.parent === this.visible && this.editor.active() !== cached.model) {
        this.editor.select(cached.model);
        return;
      }
      included.delete(id);
      this.included.set(included);
      if (cached?.model) this.hide(cached.model);
      return;
    }

    this.included.set(included.add(id));
    this.requestedId = id;
    if (cached) {
      if (!cached.model) return;
      if (cached.placed) {
        this.visible.add(cached.model);
        this.editor.select(cached.model);
      } else {
        this.pending.add(cached.model);
      }
      return;
    }

    const piece: Piece = { placed: false };
    this.pieces.set(id, piece);
    this.loading.update((count) => count + 1);
    try {
      const model = await this.loadModel(item);
      if (this.disposed) {
        disposeModel(model);
        return;
      }
      piece.model = model;
      if (this.included().has(id)) this.pending.add(model);
    } catch {
      this.pieces.delete(id);
      const ids = new Set(this.included());
      if (!this.disposed && ids.delete(id)) {
        this.included.set(ids);
        this.failed.set(true);
      }
    } finally {
      this.loading.update((count) => count - 1);
    }
  }

  private hide(model: FurnitureModel): void {
    if (this.pending.delete(model) && !this.pending.size) this.ground.reset();
    model.removeFromParent();
    if (this.editor.active() !== model) return;
    const next = this.visible.children.find((child) => child instanceof FurnitureModel);
    this.editor.select(next ?? null);
  }

  update(tracking: boolean, now = performance.now()): void {
    if (this.disposed) return;
    this.gestures.setEnabled(tracking);
    if (!tracking) {
      this.ground.reset();
      this.scanning.set(true);
      return;
    }
    if (!this.pending.size) {
      if (this.scanning()) this.scanning.set(false);
      return;
    }
    const point = this.ground.locate(this.camera, now);
    this.scanning.set(!point);
    if (!point) return;
    for (const model of this.pending) {
      this.place(model, point);
      const piece = this.pieces.get(model.item.id);
      if (piece) piece.placed = true;
      if (model.item.id === this.requestedId || !this.editor.active()) this.editor.select(model);
    }
    this.pending.clear();
    this.ground.reset();
  }

  private place(model: FurnitureModel, point: Vector3): void {
    model.groundY = point.y;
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
      const screen = ray.origin.clone().setY(point.y + midHeight).project(this.camera);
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
    this.editor.dispose();
    this.scene.remove(this.visible, this.light, this.ambient);
    for (const piece of this.pieces.values()) {
      if (piece.model) disposeModel(piece.model);
    }
    this.pieces.clear();
    this.pending.clear();
    this.visible.clear();
  }
}
