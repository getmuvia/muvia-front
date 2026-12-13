import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { disposeModel, floorAligned } from './furniture';

describe('AR furniture', () => {
  it('centres the footprint at floor level without changing the size of the model', () => {
    const model = new Mesh(new BoxGeometry(2, 1, 3));
    model.position.set(10, -7, 13);
    const item = floorAligned(model);
    const bounds = new Box3().setFromObject(item);
    expect(bounds.getSize(new Vector3()).toArray()).toEqual([2, 1, 3]);
    expect(bounds.getCenter(new Vector3()).toArray()).toEqual([0, 0.5, 0]);
    expect(bounds.min.y).toBe(0);
    disposeModel(item);
  });

  it('rejects a model with no visible geometry', () => {
    expect(() => floorAligned(new Group())).toThrow('No geometry');
  });

  it('releases GPU resources including shared textures once per model', () => {
    const map = new Texture();
    const material = new MeshStandardMaterial({ map });
    const mesh = new Mesh(new BoxGeometry(), [material, new MeshStandardMaterial({ map })]);
    const textureDisposed = vi.spyOn(map, 'dispose');
    const materialDisposed = vi.spyOn(material, 'dispose');
    const geometryDisposed = vi.spyOn(mesh.geometry, 'dispose');
    disposeModel(mesh);
    expect(textureDisposed).toHaveBeenCalledTimes(1);
    expect(materialDisposed).toHaveBeenCalledOnce();
    expect(geometryDisposed).toHaveBeenCalledOnce();
  });
});
