import { Box3, Group, Mesh, Texture, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ArItem } from './ar-item';

export class FurnitureModel extends Group {
  groundY = 0;

  constructor(readonly item: ArItem, readonly size: Vector3) {
    super();
  }
}

export async function loadFurniture(item: ArItem): Promise<FurnitureModel> {
  if (!item.modelUrl) throw new Error('Missing GLB model');
  const { scene } = await new GLTFLoader().loadAsync(item.modelUrl);
  try {
    return floorAligned(scene, item);
  } catch (error) {
    disposeModel(scene);
    throw error;
  }
}

export function floorAligned(model: Object3D, item: ArItem): FurnitureModel {
  // A rotated mesh's transformed bounding box can extend below its actual feet.
  // Measure vertices once on load, never in the camera loop.
  const bounds = new Box3().setFromObject(model, true);
  if (bounds.isEmpty()) throw new Error('No geometry in furniture model');

  // Keep the authored metric scale and rotate around the centre of the footprint.
  const base = bounds.getCenter(new Vector3());
  base.y = bounds.min.y;
  model.position.sub(base);
  const furniture = new FurnitureModel(item, bounds.getSize(new Vector3()));
  furniture.add(model);
  return furniture;
}

export function disposeModel(model: Object3D): void {
  const textures = new Set<Texture>();
  model.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value);
      }
      material.dispose();
    }
  });
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) {
      texture.image.close();
    }
  }
}
