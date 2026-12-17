import {
  Box3, Box3Helper, type Camera, type Color, Group, MathUtils, Plane, Raycaster, Vector2, Vector3,
} from 'three';
import type { FloorPoint, PlacedFurniture } from '../models/room-furniture';
import type { FurnitureModels } from './furniture-models';

export function createFurnitureLayer(models: FurnitureModels, highlight: Color) {
  const group = new Group();
  group.name = 'room-furniture';
  const instances = new Map<string, Group>();
  const raycaster = new Raycaster();
  const plane = new Plane(new Vector3(0, 1, 0));
  let marker: Box3Helper | undefined;
  let selectable: Group[] = [];

  function aim(ndcX: number, ndcY: number, camera: Camera): void {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera);
  }

  function project(ndcX: number, ndcY: number, camera: Camera, height: number): FloorPoint | null {
    aim(ndcX, ndcY, camera);
    plane.constant = -height;
    if (Math.abs(raycaster.ray.direction.y) < 0.01) return null;
    return raycaster.ray.intersectPlane(plane, new Vector3());
  }

  function projectFloorPoint(ndcX: number, ndcY: number, camera: Camera): FloorPoint {
    const hit = project(ndcX, ndcY, camera, 0);
    if (hit) return hit;
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    forward.y = 0;
    forward.normalize();
    return {
      x: camera.position.x + forward.x * 1.6,
      z: camera.position.z + forward.z * 1.6,
    };
  }

  function pick(ndcX: number, ndcY: number, camera: Camera) {
    aim(ndcX, ndcY, camera);
    group.updateMatrixWorld(true);
    const hit = raycaster.intersectObjects(selectable)[0];
    if (!hit) return null;
    let root = hit.object;
    while (root.parent && root.parent !== group) root = root.parent;
    return { id: root.name, origin: root.position.clone(), point: hit.point };
  }

  function mark(item: PlacedFurniture, model: Group): void {
    if (!marker) {
      marker = new Box3Helper(new Box3(), highlight);
      marker.renderOrder = 1;
      if (!Array.isArray(marker.material)) {
        marker.material.depthTest = false;
        marker.material.depthWrite = false;
      }
      marker.raycast = () => {};
    }
    const [width, height, depth] = item.footprint;
    marker.box.min.set(-width / 2, 0, -depth / 2);
    marker.box.max.set(width / 2, height, depth / 2);
    model.add(marker);
  }

  function sync(items: readonly PlacedFurniture[], selection?: string): void {
    marker?.removeFromParent();
    const ids = new Set(items.map((item) => item.instanceId));
    for (const [id, model] of instances) {
      if (ids.has(id)) continue;
      group.remove(model);
      instances.delete(id);
    }
    selectable = [];
    for (const item of items) {
      let model = instances.get(item.instanceId);
      if (!model) {
        model = models.clone(item.product.modelUrl);
        model.name = item.instanceId;
        instances.set(item.instanceId, model);
        group.add(model);
      }
      model.position.set(...item.position);
      model.rotation.y = MathUtils.degToRad(item.rotation);
      model.scale.setScalar(item.scale);
      if (item.locked) continue;
      selectable.push(model);
      if (selection === item.instanceId) mark(item, model);
    }
  }

  return {
    group, projectFloorPoint, project, pick, sync,
    dispose() {
      marker?.dispose();
      group.clear();
      instances.clear();
      selectable = [];
    },
  };
}
