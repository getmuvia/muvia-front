import {
  Box3,
  type Camera,
  Group,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { disposeModel } from '@features/ar-space/furniture';
import type { RoomDimensions } from '../models/room';
import {
  clampFurniturePosition,
  findFloorPlacement,
  type FloorPoint,
  type PlacedFurniture,
  type RoomProductItem,
} from '../models/room-furniture';

interface LoadedTemplate {
  readonly template: Group;
  readonly footprint: readonly [number, number, number];
}

const FLOOR_PLANE = new Plane(new Vector3(0, 1, 0), 0);

export function createFurnitureLayer(onChange: () => void) {
  const group = new Group();
  group.name = 'room-furniture';
  const cache = new Map<string, Promise<LoadedTemplate>>();
  const resolvedTemplates: Group[] = [];
  const instances = new Map<string, Group>();
  const raycaster = new Raycaster();
  let disposed = false;

  function loadTemplate(modelUrl: string): Promise<LoadedTemplate> {
    const cached = cache.get(modelUrl);
    if (cached) return cached;

    const pending = new GLTFLoader()
      .loadAsync(modelUrl)
      .then(({ scene }) => {
        // Measure authored GLB vertices once at original metric scale (1:1) without fake catalog dimensions.
        const bounds = new Box3().setFromObject(scene, true);
        if (bounds.isEmpty()) {
          disposeModel(scene);
          throw new Error('Empty GLB furniture geometry');
        }
        const center = bounds.getCenter(new Vector3());
        const size = bounds.getSize(new Vector3());
        scene.position.sub(new Vector3(center.x, bounds.min.y, center.z));

        const template = new Group();
        template.add(scene);

        if (disposed) {
          disposeModel(template);
          throw new Error('Viewport disposed during GLB load');
        }

        resolvedTemplates.push(template);
        return {
          template,
          footprint: [size.x, size.y, size.z] as const,
        };
      })
      .catch((error) => {
        cache.delete(modelUrl);
        throw error;
      });

    cache.set(modelUrl, pending);
    return pending;
  }

  function projectFloorPoint(ndcX: number, ndcY: number, camera: Camera): FloorPoint {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera);
    const hit = new Vector3();
    if (raycaster.ray.direction.y < -0.01 && raycaster.ray.intersectPlane(FLOOR_PLANE, hit)) {
      return { x: hit.x, z: hit.z };
    }
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6) forward.normalize();
    return {
      x: camera.position.x + forward.x * 1.6,
      z: camera.position.z + forward.z * 1.6,
    };
  }

  return {
    group,
    projectFloorPoint,
    async place(
      instanceId: string,
      item: RoomProductItem,
      room: RoomDimensions,
      existing: readonly PlacedFurniture[],
      dropPoint?: FloorPoint,
    ): Promise<PlacedFurniture> {
      const { template, footprint } = await loadTemplate(item.modelUrl);
      if (disposed) throw new Error('Viewport disposed');
      const position = findFloorPlacement(room, footprint, existing, dropPoint);
      const clone = template.clone(true);
      clone.position.set(...position);
      instances.set(instanceId, clone);
      group.add(clone);
      onChange();
      return { instanceId, product: item, position, footprint };
    },
    clampAll(room: RoomDimensions, items: readonly PlacedFurniture[]): PlacedFurniture[] {
      let changed = false;
      const next = items.map((item) => {
        const clamped = clampFurniturePosition(
          room,
          item.footprint,
          item.position[0],
          item.position[2],
        );
        if (clamped[0] === item.position[0] && clamped[2] === item.position[2]) return item;
        changed = true;
        instances.get(item.instanceId)?.position.set(...clamped);
        return { ...item, position: clamped };
      });
      if (changed) onChange();
      return changed ? next : [...items];
    },
    remove(instanceId: string) {
      const clone = instances.get(instanceId);
      if (!clone) return;
      group.remove(clone);
      instances.delete(instanceId);
      onChange();
    },
    clear() {
      if (instances.size === 0) return;
      for (const clone of instances.values()) group.remove(clone);
      instances.clear();
      onChange();
    },
    dispose() {
      disposed = true;
      for (const clone of instances.values()) group.remove(clone);
      instances.clear();
      cache.clear();
      for (const template of resolvedTemplates.splice(0)) {
        disposeModel(template);
      }
    },
  };
}
