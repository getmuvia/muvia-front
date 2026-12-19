import { type Camera, Color, Scene, WebGLRenderer } from 'three';
import {
  EMPTY_ROOM,
  type DragMode,
  type Room,
  type ViewMode,
  type Wall,
} from '../models/room';
import type { PlacedFurniture } from '../models/room-furniture';
import type { FurnitureEditor } from '../services/furniture-editor';
import type { FurnitureModels } from './furniture-models';
import { bindFurniturePointer } from './furniture-pointer';
import { createRoomNavigation } from './room-camera';
import type { MoveDirection } from './room-first-person';
import { createFurnitureLayer } from './room-furniture-layer';
import { createContactShadows } from './contact-shadows';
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

export interface NormalizedDropPoint {
  readonly ndcX: number;
  readonly ndcY: number;
}

export function attachRoomViewport(
  canvas: HTMLCanvasElement,
  models: FurnitureModels,
  editor: FurnitureEditor,
  callbacks: RoomViewportCallbacks,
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

  const rootScene = new Scene();
  const furniture = createFurnitureLayer(models, color('--color-action'));
  let shadows: ReturnType<typeof createContactShadows> | undefined;
  rootScene.add(furniture.group);

  let current: ReturnType<typeof createRoomScene> | undefined;
  let visibleWalls: ReadonlySet<Wall> = new Set();
  let viewportWidth = 0;
  let viewportHeight = 0;
  let furnished = false;

  const navigation = createRoomNavigation(EMPTY_ROOM, canvas, () => draw());

  const stopPointer = bindFurniturePointer(canvas, navigation.activeCamera, furniture, editor);

  function draw(): void {
    if (!current || !viewportWidth || !viewportHeight) return;
    try {
      const camera = navigation.activeCamera();
      const mode = navigation.mode();
      visibleWalls = current.updateVisibility(camera, mode, furnished);
      renderer.render(rootScene, camera);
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
    capture(): string {
      if (!current || !viewportWidth || !viewportHeight || renderer.getContext().isContextLost()) {
        throw new Error('Viewport unavailable');
      }
      renderer.render(rootScene, navigation.activeCamera());
      const png = canvas.toDataURL('image/png');
      if (!png.startsWith('data:image/png;base64,')) throw new Error('PNG unavailable');
      return png;
    },
    update(room: Room, resetCamera = false) {
      if (current) {
        rootScene.remove(current.scene);
        current.dispose();
      }
      current = createRoomScene(room, palette);
      rootScene.add(current.scene);
      navigation.setRoom(room, !resetCamera);
      draw();
    },
    projectDrop(drop: NormalizedDropPoint) {
      return furniture.projectFloorPoint(drop.ndcX, drop.ndcY, navigation.activeCamera());
    },
    syncFurniture(items: readonly PlacedFurniture[], selected?: string) {
      furnished = items.length > 0;
      furniture.sync(items, selected);
      if (items.length && !shadows) {
        shadows = createContactShadows(palette.graphite);
        rootScene.add(shadows.group);
      }
      shadows?.sync(items);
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
      stopPointer();
      navigation.dispose();
      furniture.dispose();
      shadows?.dispose();
      if (current) {
        rootScene.remove(current.scene);
        current.dispose();
      }
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
