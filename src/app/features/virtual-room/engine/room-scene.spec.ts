import { Box3, Color, Matrix4, Mesh, Vector3 } from 'three';
import { EXAMPLE_ROOM } from '../models/room';
import { createRoomCamera } from './room-camera';
import { createRoomScene } from './room-scene';

function sampleScene() {
  return createRoomScene(EXAMPLE_ROOM, {
    canvas: new Color(),
    line: new Color(),
    graphite: new Color(),
  });
}

describe('Virtual room geometry', () => {
  it('places the finished floor at zero and keeps the walls outside the usable area', () => {
    const { scene, dispose } = sampleScene();
    const { width, height, depth } = EXAMPLE_ROOM;
    const bounds = scene.children
      .filter((object) => object instanceof Mesh)
      .map((mesh) => new Box3().setFromObject(mesh));
    const floor = bounds.find((box) => box.min.y < 0)!;
    expect(floor.max.y).toBeCloseTo(0);
    expect(floor.max.x).toBeCloseTo(width / 2);
    expect(floor.max.z).toBeCloseTo(depth / 2);
    const walls = bounds.filter((box) => box.max.y === height);
    expect(walls).toHaveLength(2);
    expect(Math.min(...walls.map((box) => box.max.x))).toBeCloseTo(-width / 2);
    expect(Math.min(...walls.map((box) => box.max.z))).toBeCloseTo(-depth / 2);
    dispose();
  });

  it('fits the entire model without distortion after changing orientation', () => {
    const { scene, dispose } = sampleScene();
    const { camera, fit } = createRoomCamera(scene);
    const bounds = new Box3().setFromObject(scene);
    for (const aspect of [1, 2, 0.5]) {
      fit(aspect);
      const projection = new Matrix4().multiplyMatrices(
        camera.projectionMatrix, camera.matrixWorldInverse,
      );
      const projected = bounds.clone().applyMatrix4(projection);
      const extent = projected.getSize(new Vector3());
      expect(projected.getCenter(new Vector3()).length()).toBeCloseTo(0);
      expect(Math.max(extent.x, extent.y)).toBeCloseTo(2);
      expect(extent.z).toBeLessThan(2);
      expect(camera.right / camera.top).toBeCloseTo(aspect);
    }
    dispose();
  });
});
