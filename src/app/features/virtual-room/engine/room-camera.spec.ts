import { OrthographicCamera, PerspectiveCamera } from 'three';
import { EMPTY_ROOM } from '../models/room';
import { createRoomNavigation } from './room-camera';

describe('Room camera navigation', () => {
  it('supports orbital perspective zoom, pan, wall focus, and view reset', () => {
    const onChange = vi.fn();
    const canvas = document.createElement('canvas');
    const nav = createRoomNavigation(EMPTY_ROOM, canvas, onChange);
    nav.fit(16 / 9);

    const camera = nav.activeCamera() as PerspectiveCamera;
    expect(camera).toBeInstanceOf(PerspectiveCamera);
    const initialPosition = camera.position.clone();
    expect(initialPosition.x).toBeGreaterThan(0);
    expect(initialPosition.z).toBeGreaterThan(0);

    nav.zoom(1);
    expect(camera.position.length()).toBeLessThan(initialPosition.length());

    const beforePan = camera.position.clone();
    nav.setDragMode('pan');
    expect(nav.dragMode()).toBe('pan');
    nav.pan(1.2, 0.5);
    expect(camera.position.distanceTo(beforePan)).toBeGreaterThan(0.5);

    nav.focusWall('front', new Set(['back', 'left']));
    expect(camera.position.x).toBeLessThan(0);
    expect(camera.position.z).toBeLessThan(0);

    nav.reset();
    expect(camera.position.distanceTo(initialPosition)).toBeLessThan(1e-5);
    nav.dispose();
  });

  it('switches to top-down orthographic plan view with zoom, pan, and reset', () => {
    const onChange = vi.fn();
    const nav = createRoomNavigation(EMPTY_ROOM, null, onChange);
    nav.fit(1);
    nav.setMode('top');

    const camera = nav.activeCamera() as OrthographicCamera;
    expect(camera).toBeInstanceOf(OrthographicCamera);
    expect(camera.zoom).toBe(1);

    nav.zoom(1);
    expect(camera.zoom).toBeGreaterThan(1);

    nav.pan(0.8, -0.4);
    expect(Math.hypot(camera.position.x, camera.position.z)).toBeGreaterThan(0.5);

    nav.reset();
    expect(camera.zoom).toBe(1);
    expect(camera.position.x).toBeCloseTo(0);
    expect(camera.position.z).toBeCloseTo(1e-4);
    nav.dispose();
  });

  it('navigates in first-person with look drag, wall collision clamping, and FOV zoom', () => {
    const onChange = vi.fn();
    const canvas = document.createElement('canvas');
    const nav = createRoomNavigation(EMPTY_ROOM, canvas, onChange);
    nav.setMode('first-person');

    const camera = nav.activeCamera() as PerspectiveCamera;
    expect(camera).toBeInstanceOf(PerspectiveCamera);
    expect(camera.position.y).toBeGreaterThan(1);
    expect(camera.position.y).toBeLessThan(EMPTY_ROOM.height);

    // Walk far beyond the back and right walls and verify interior clamping.
    nav.moveFirstPerson(50, 50);
    expect(camera.position.x).toBeLessThanOrEqual(EMPTY_ROOM.width / 2 - 0.2);
    expect(camera.position.z).toBeGreaterThanOrEqual(-EMPTY_ROOM.depth / 2 + 0.2);

    const initialRotationY = camera.rotation.y;
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', { pointerId: 1, clientX: 100, clientY: 100, button: 0 }),
    );
    canvas.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 180, clientY: 120 }),
    );
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 }));
    expect(camera.rotation.y).not.toBe(initialRotationY);

    const initialFov = camera.fov;
    nav.zoom(1);
    expect(camera.fov).toBeLessThan(initialFov);

    // Resizing the room clamps the first-person position inside the smaller interior.
    nav.setRoom({ width: 1.4, depth: 1.4, height: 2.2 }, true);
    expect(Math.abs(camera.position.x)).toBeLessThan(0.7);
    expect(Math.abs(camera.position.z)).toBeLessThan(0.7);

    nav.reset();
    expect(camera.fov).toBe(initialFov);
    expect(camera.position.x).toBeCloseTo(0);
    nav.dispose();
  });
});
