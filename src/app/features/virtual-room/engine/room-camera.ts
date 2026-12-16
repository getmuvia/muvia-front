import { Box3, OrthographicCamera, Vector3, type Scene } from 'three';

export function createRoomCamera(scene: Scene) {
  const bounds = new Box3().setFromObject(scene);
  const center = bounds.getCenter(new Vector3());
  const diagonal = bounds.getSize(new Vector3()).length();
  const camera = new OrthographicCamera();
  camera.position.set(3, 3, 4).setLength(diagonal).add(center);
  camera.lookAt(center);
  camera.near = diagonal / 2;
  camera.far = diagonal * 1.5;
  camera.updateMatrixWorld();

  // Fit the projected room, including wall thickness, in either orientation.
  const extent = bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new Vector3());
  return {
    camera,
    fit(aspect: number) {
      const halfHeight = Math.max(extent.y, extent.x / aspect) / 2;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.right = halfHeight * aspect;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
    },
  };
}
