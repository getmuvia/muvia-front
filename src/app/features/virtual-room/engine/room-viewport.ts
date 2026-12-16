import { Color, WebGLRenderer } from 'three';
import type { RoomDimensions } from '../models/room';
import { createRoomCamera } from './room-camera';
import { createRoomScene } from './room-scene';

export function attachRoomViewport(
  canvas: HTMLCanvasElement,
  room: RoomDimensions,
  onState: (state: 'ready' | 'error') => void,
): () => void {
  const styles = getComputedStyle(canvas);
  const color = (token: string) => new Color(styles.getPropertyValue(token).trim());
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  const { scene, dispose } = createRoomScene(room, {
    canvas: color('--color-canvas'),
    line: color('--color-line'),
    graphite: color('--color-graphite'),
  });
  const { camera, fit } = createRoomCamera(scene);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;

    try {
      fit(width / height);
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
      onState('ready');
    } catch {
      onState('error');
    }
  });
  observer.observe(canvas);

  return () => {
    observer.disconnect();
    dispose();
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  };
}
