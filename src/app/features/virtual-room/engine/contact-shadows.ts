import {
  type Color, DataTexture, Group, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry,
} from 'three';
import type { PlacedFurniture } from '../models/room-furniture';

function shadowMask(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const u = ((i % size) + 0.5) * 2 / size - 1;
    const v = (Math.floor(i / size) + 0.5) * 2 / size - 1;
    const falloff = Math.max(0, 1 - u ** 8 - v ** 8);
    data.set([255, 255, 255, Math.round(255 * falloff)], i * 4);
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Share one feathered mask across the room, independent of model geometry and picking.
export function createContactShadows(color: Color) {
  const group = new Group();
  const geometry = new PlaneGeometry().rotateX(-Math.PI / 2);
  const map = shadowMask();
  const planes: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];

  function sync(items: readonly PlacedFurniture[]) {
    while (planes.length > items.length) {
      const removed = planes.pop()!;
      removed.removeFromParent();
      removed.material.dispose();
    }
    items.forEach((item, index) => {
      let plane = planes[index];
      if (!plane) {
        const material = new MeshBasicMaterial({ color, map, transparent: true, depthWrite: false });
        plane = new Mesh(geometry, material);
        planes.push(plane);
        group.add(plane);
      }
      const [x, elevation, z] = item.position;
      plane.position.set(x, 0.002, z);
      plane.rotation.y = MathUtils.degToRad(item.rotation);
      // Extend beyond solid plinths so the soft edge remains visible at floor level.
      const width = item.footprint[0] * item.scale;
      const depth = item.footprint[2] * item.scale;
      const spread = Math.min(0.12, Math.min(width, depth) * 0.2);
      plane.scale.set(width + spread, 1, depth + spread);
      plane.material.opacity = 0.36 * Math.exp(-4 * elevation);
    });
  }

  return {
    group, sync,
    dispose() {
      sync([]);
      geometry.dispose();
      map.dispose();
    },
  };
}
