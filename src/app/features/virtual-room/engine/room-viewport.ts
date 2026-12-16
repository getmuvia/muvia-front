import { Color, WebGLRenderer } from 'three';
import type { Room } from '../models/room';
import { createRoomCamera } from './room-camera';
import { createRoomScene } from './room-scene';

export function attachRoomViewport(
  canvas: HTMLCanvasElement,
  onState: (state: 'ready' | 'error') => void,
) {
  const styles = getComputedStyle(canvas);
  const color = (token: string) => new Color(styles.getPropertyValue(token).trim());
  const palette = {
    canvas: color('--color-canvas'),
    line: color('--color-line'),
    graphite: color('--color-graphite'),
    link: color('--color-link'),
  };
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  let current: ReturnType<typeof createRoomScene> | undefined;
  let view: ReturnType<typeof createRoomCamera> | undefined;
  let aspect = 0;

  function draw(): void {
    if (!current || !view || !aspect) return;
    try {
      view.fit(aspect);
      renderer.render(current.scene, view.camera);
      onState('ready');
    } catch {
      onState('error');
    }
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    aspect = width / height;
    renderer.setSize(width, height, false);
    draw();
  });
  observer.observe(canvas);

  return {
    update(room: Room, opposite: boolean) {
      current?.dispose();
      current = createRoomScene(room, palette, opposite);
      view = createRoomCamera(current.scene);
      draw();
    },
    dispose() {
      observer.disconnect();
      current?.dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
