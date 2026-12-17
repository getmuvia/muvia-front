import { Box3, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '@features/ar-space/furniture';
import type { PlacedFurniture } from '../models/room-furniture';

interface Template {
  readonly model: Group;
  readonly footprint: PlacedFurniture['footprint'];
}

/** The editor owns the shared GLB assets across undo, redo and WebGL context recovery. */
export class FurnitureModels {
  private readonly templates = new Map<string, Template>();
  private readonly pending = new Map<string, Promise<Template>>();
  private disposed = false;

  async load(url: string): Promise<Template> {
    const cached = this.templates.get(url) ?? this.pending.get(url);
    if (cached) return cached;
    const request = this.prepare(url).finally(() => this.pending.delete(url));
    this.pending.set(url, request);
    return request;
  }

  clone(url: string): Group {
    const template = this.templates.get(url);
    if (!template) throw new Error('Furniture model is not loaded');
    return template.model.clone(true);
  }

  dispose(): void {
    this.disposed = true;
    for (const { model } of this.templates.values()) disposeModel(model);
    this.templates.clear();
  }

  private async prepare(url: string): Promise<Template> {
    const { scene } = await new GLTFLoader().loadAsync(url);
    const bounds = new Box3().setFromObject(scene, true);
    if (this.disposed || bounds.isEmpty()) {
      disposeModel(scene);
      throw new Error('Furniture model unavailable');
    }
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    scene.position.sub(new Vector3(center.x, bounds.min.y, center.z));
    const model = new Group().add(scene);
    const template = { model, footprint: size.toArray() };
    this.templates.set(url, template);
    return template;
  }
}
