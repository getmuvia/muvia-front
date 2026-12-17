import { type Camera, Color, WebGLRenderer } from 'three';
import { EMPTY_ROOM, type DragMode, type Room, type ViewMode, type Wall } from '../models/room';
import { createRoomNavigation } from './room-camera';
import type { MoveDirection } from './room-first-person';
import { createRoomScene } from './room-scene';

export interface RoomFrameSnapshot {
  readonly camera: Camera;
  readonly mode: ViewMode;
  readonly visibleWalls: ReadonlySet<Wall>;
  readonly width: number;
  readonly height: number;
}

export interface RoomViewportCallbacks {
  readonly onState: (state: 'ready' | 'error') => void;
  readonly onFrame?: (snapshot: RoomFrameSnapshot) => void;
}

export function attachRoomViewport(canvas: HTMLCanvasElement, callbacks: RoomViewportCallbacks) {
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
  let visibleWalls: ReadonlySet<Wall> = new Set();
  let viewportWidth = 0;
  let viewportHeight = 0;

  const navigation = createRoomNavigation(EMPTY_ROOM, canvas, () => draw());

  function draw(): void {
    if (!current || !viewportWidth || !viewportHeight) return;
    try {
      const camera = navigation.activeCamera();
      const mode = navigation.mode();
      visibleWalls = current.updateVisibility(camera, mode);
      renderer.render(current.scene, camera);
      callbacks.onState('ready');
      callbacks.onFrame?.({
        camera,
        mode,
        visibleWalls,
        width: viewportWidth,
        height: viewportHeight,
      });
    } catch {
      callbacks.onState('error');
    }
  }

  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    viewportWidth = width;
    viewportHeight = height;
    navigation.fit(width / height);
    renderer.setSize(width, height, false);
    draw();
  });
  observer.observe(canvas);

  return {
    update(room: Room, resetCamera = false) {
      current?.dispose();
      current = createRoomScene(room, palette);
      navigation.setRoom(room, !resetCamera);
      draw();
    },
    setMode(mode: ViewMode) {
      navigation.setMode(mode);
    },
    setDragMode(dragMode: DragMode) {
      navigation.setDragMode(dragMode);
    },
    zoom(direction: 1 | -1) {
      navigation.zoom(direction);
    },
    focusWall(wall: Wall) {
      navigation.focusWall(wall, visibleWalls);
    },
    moveFirstPerson(forward: number, strafe: number) {
      navigation.moveFirstPerson(forward, strafe);
    },
    holdFirstPerson(direction: MoveDirection, active: boolean) {
      navigation.holdFirstPerson(direction, active);
    },
    resetView() {
      navigation.reset();
    },
    refreshFrame() {
      draw();
    },
    dispose() {
      observer.disconnect();
      navigation.dispose();
      current?.dispose();
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
