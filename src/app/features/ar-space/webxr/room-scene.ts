import {
  DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import type { ArItem } from '../ar-item';
import { disposeModel, loadFurniture, type FurnitureModel } from '../furniture';
import { FurnitureEditor } from '../furniture-editor';
import { FurnitureGestures } from '../furniture-gestures';

export class RoomScene {
  readonly editor = new FurnitureEditor();
  private readonly renderer = new WebGLRenderer({ alpha: true, antialias: true });
  private readonly camera = new PerspectiveCamera();
  private readonly scene = new Scene();
  private readonly furniture = new Group();
  private readonly models = new Map<string, FurnitureModel>();
  private readonly gestures: FurnitureGestures;
  private moving: FurnitureModel | undefined;
  private hitSource?: XRHitTestSource;
  private disposed = false;

  constructor(surface: HTMLElement, private readonly onSurface: (found: boolean) => void) {
    this.gestures = new FurnitureGestures(surface, this.camera, this.furniture, this.editor);
  }

  async start(session: XRSession): Promise<void> {
    const viewer = await session.requestReferenceSpace('viewer');
    const source = await session.requestHitTestSource?.({ space: viewer });
    if (!source) throw new Error('AR hit testing is unavailable');
    if (this.disposed) {
      source.cancel();
      return;
    }
    this.hitSource = source;
    const light = new DirectionalLight();
    light.position.set(2, 4, 3);
    this.scene.add(this.furniture, new HemisphereLight(), light);
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    if (this.disposed) return;
    this.renderer.setAnimationLoop((_, frame) => {
      const reference = this.renderer.xr.getReferenceSpace();
      if (this.moving && frame && reference) {
        // The local Y axis of the hit points along the surface normal.
        const pose = frame.getHitTestResults(source)
          .map((hit) => hit.getPose(reference))
          .find((pose) => pose && pose.transform.matrix[5] > 0.9);
        this.moving.visible = !!pose;
        if (pose) {
          const { x, y, z } = pose.transform.position;
          this.moving.groundY = y;
          this.moving.position.set(x, y + this.editor.heightCm() / 100, z);
        }
        this.onSurface(!!pose);
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  has(id: string): boolean {
    return this.models.has(id);
  }

  select(id: string): void {
    const model = this.models.get(id);
    this.gestures.cancel();
    this.gestures.setEnabled(!!model);
    this.editor.select(model ?? null);
  }

  async preview(item: ArItem): Promise<void> {
    const model = await loadFurniture(item);
    if (this.disposed) {
      disposeModel(model);
      return;
    }
    this.models.set(item.id, model);
    this.furniture.add(model);
    this.move(item.id);
  }

  move(id: string): void {
    this.gestures.setEnabled(false);
    this.moving = this.models.get(id);
    this.editor.select(this.moving ?? null);
    if (this.moving) this.moving.visible = false;
    this.onSurface(false);
  }

  place(): void {
    this.moving = undefined;
    this.gestures.setEnabled(true);
    this.onSurface(false);
  }

  rotate(): void {
    this.editor.active()?.rotateY(Math.PI / 12);
  }

  remove(id: string): void {
    const model = this.models.get(id);
    if (!model) return;
    if (model === this.moving) this.place();
    this.models.delete(id);
    if (this.editor.active() === model) this.editor.select(null);
    this.furniture.remove(model);
    disposeModel(model);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.hitSource?.cancel();
    this.gestures.dispose();
    this.editor.dispose();
    for (const id of this.models.keys()) this.remove(id);
    this.renderer.dispose();
  }
}
