import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { GroundTracker } from './ground-tracker';
import type { SurfaceHit } from './xr-engine';

function hit(height: number, type: SurfaceHit['type'] = 'DETECTED_SURFACE'): SurfaceHit {
  return { type, position: new Vector3(0, height, 0), rotation: new Quaternion() };
}

describe('GroundTracker', () => {
  const camera = new PerspectiveCamera(60, 1, 0.01, 100);
  const hitTest = vi.fn<() => SurfaceHit[]>();
  let ground: GroundTracker;

  beforeEach(() => {
    camera.position.set(0, 1.5, 3);
    camera.lookAt(0, 0, 0);
    hitTest.mockReset().mockReturnValue([]);
    ground = new GroundTracker({ hitTest });
  });

  it('waits for consistent measurements and uses a detected floor above the nominal origin', () => {
    hitTest.mockReturnValue([hit(0, 'ESTIMATED_SURFACE'), hit(0.2), hit(0.8, 'FEATURE_POINT')]);
    expect(ground.locate(camera, 0)).toBeUndefined();
    expect(ground.locate(camera, 20)).toBeUndefined();
    expect(hitTest).toHaveBeenCalledTimes(1);
    expect(ground.locate(camera, 100)).toBeUndefined();
    expect(ground.locate(camera, 200)).toBeUndefined();
    const point = ground.locate(camera, 300);
    expect(point?.y).toBeCloseTo(0.2);
    expect(point?.z).toBeCloseTo(0.4);
    expect(hitTest).toHaveBeenCalledTimes(4);
  });

  it('rejects walls, the horizon and surfaces above the camera even after the fallback delay', () => {
    const wall = hit(0.3);
    wall.rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
    hitTest.mockReturnValue([wall, hit(2)]);
    for (let t = 0; t <= 1500; t += 100) expect(ground.locate(camera, t)).toBeUndefined();
    camera.lookAt(0, 1.5, 0);
    hitTest.mockReturnValue([hit(0)]);
    for (let t = 1600; t <= 2200; t += 100) expect(ground.locate(camera, t)).toBeUndefined();
  });

  it('discards samples when the surface changes, camera height jumps or tracking is lost', () => {
    hitTest.mockReturnValue([hit(-0.02, 'FEATURE_POINT')]);
    for (let t = 0; t <= 200; t += 100) expect(ground.locate(camera, t)).toBeUndefined();
    hitTest.mockReturnValue([hit(0.15)]);
    expect(ground.locate(camera, 300)).toBeUndefined();
    expect(ground.locate(camera, 400)).toBeUndefined();
    camera.position.y += 0.5;
    expect(ground.locate(camera, 500)).toBeUndefined();
    expect(ground.locate(camera, 600)).toBeUndefined();
    ground.reset();
    for (let t = 700; t <= 900; t += 100) expect(ground.locate(camera, t)).toBeUndefined();
    expect(ground.locate(camera, 1000)?.y).toBeCloseTo(0.15);
  });

  it('only uses the estimated ground after sustained tracking with no reliable hit', () => {
    hitTest.mockReturnValue([hit(0.8, 'FEATURE_POINT')]);
    for (let t = 0; t < 1200; t += 100) expect(ground.locate(camera, t)).toBeUndefined();
    expect(ground.locate(camera, 1200)?.y).toBeCloseTo(0);
  });
});
