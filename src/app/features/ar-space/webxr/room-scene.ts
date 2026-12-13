import {
  DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Group,
} from 'three';
import type { ArItem } from '../ar-item';
import { disposeModel, loadFurniture } from '../furniture';

export class RoomScene {
  private readonly renderer = new WebGLRenderer({ alpha: true, antialias: true });
  private readonly camera = new PerspectiveCamera();
  private readonly scene = new Scene();
  private readonly models = new Map<string, Group>();
  private moving: Group | undefined;
  private hitSource?: XRHitTestSource;
  private disposed = false;

  constructor(private readonly onSurface: (found: boolean) => void) {}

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
    this.scene.add(new HemisphereLight(), light);
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    if (this.disposed) return;
    this.renderer.setAnimationLoop((_, frame) => {
      const reference = this.renderer.xr.getReferenceSpace();
      if (this.moving && frame && reference) {
        const pose = frame.getHitTestResults(source)[0]?.getPose(reference);
        // The local Y axis of the hit points along the surface normal.
        const horizontal = !!pose && pose.transform.matrix[5] > 0.9;
        this.moving.visible = horizontal;
        if (horizontal) {
          const { x, y, z } = pose.transform.position;
          this.moving.position.set(x, y, z);
        }
        this.onSurface(horizontal);
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  has(id: string): boolean {
    return this.models.has(id);
  }

  async preview(item: ArItem): Promise<void> {
    const model = await loadFurniture(item);
    if (this.disposed) {
      disposeModel(model);
      return;
    }
    this.models.set(item.id, model);
    this.scene.add(model);
    this.move(item.id);
  }

  move(id: string): void {
    this.moving = this.models.get(id);
    if (this.moving) this.moving.visible = false;
    this.onSurface(false);
  }

  place(): void {
    this.moving = undefined;
    this.onSurface(false);
  }

  rotate(id: string): void {
    this.models.get(id)?.rotateY(Math.PI / 12);
  }

  remove(id: string): void {
    const model = this.models.get(id);
    if (!model) return;
    if (model === this.moving) this.place();
    this.models.delete(id);
    this.scene.remove(model);
    disposeModel(model);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.hitSource?.cancel();
    for (const id of this.models.keys()) this.remove(id);
    this.renderer.dispose();
  }
}
