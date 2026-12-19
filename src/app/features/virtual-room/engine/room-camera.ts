import {
  type Camera,
  MOUSE,
  MathUtils,
  OrthographicCamera,
  PerspectiveCamera,
  TOUCH,
  Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { DragMode, RoomDimensions, ViewMode, Wall } from '../models/room';
import { createFirstPersonNavigation, type MoveDirection } from './room-first-person';
import { SLAB_DEPTH } from './room-scene';
import { WALL_THICKNESS } from './wall';

// A longer lens keeps opposite edges close to parallel in the cutaway.
const PERSPECTIVE_FOV = 12;
const MAX_DISTANCE_FACTOR = 20;
const TOP_PADDING = 1.28;
const ZOOM_STEP = 1.2;
const DEFAULT_DIRECTION = new Vector3(4, 1.75, 3).normalize();

const WALL_FOCUS_DIRECTIONS: Readonly<Record<Wall, Vector3>> = {
  back: new Vector3(3, 2.4, 4).normalize(),
  left: new Vector3(4, 2.4, 3).normalize(),
  front: new Vector3(-3, 2.4, -4).normalize(),
  right: new Vector3(-4, 2.4, -3).normalize(),
};

function roomSpan(room: RoomDimensions) {
  const width = room.width + 2 * WALL_THICKNESS;
  const depth = room.depth + 2 * WALL_THICKNESS;
  const height = room.height + SLAB_DEPTH;
  const diagonal = Math.hypot(width, height, depth);
  const center = new Vector3(0, room.height * 0.45, 0);
  return { width, depth, height, diagonal, center };
}

function perspectiveDistance(diagonal: number, aspect: number): number {
  const halfVertical = MathUtils.degToRad(PERSPECTIVE_FOV / 2);
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * Math.max(aspect, 0.35));
  const limitingAngle = Math.min(halfVertical, halfHorizontal);
  return (diagonal * 0.51) / Math.sin(limitingAngle);
}

export function createRoomNavigation(
  initialRoom: RoomDimensions,
  canvas: HTMLElement | null = null,
  onChange: () => void = () => {},
) {
  let room = initialRoom;
  let currentMode: ViewMode = 'perspective';
  let currentDragMode: DragMode = 'orbit';
  let aspect = 1;
  let suppressControlEvents = false;

  const perspectiveCamera = new PerspectiveCamera(PERSPECTIVE_FOV, 1, 0.08, 1000);
  const topCamera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  const perspectiveTarget = new Vector3();
  const topTarget = new Vector3();

  const perspectiveControls = canvas ? new OrbitControls(perspectiveCamera, canvas) : null;
  const topControls = canvas ? new OrbitControls(topCamera, canvas) : null;
  const firstPerson = createFirstPersonNavigation(room, canvas, () => {
    if (currentMode === 'first-person') onChange();
  });

  if (perspectiveControls) {
    perspectiveControls.minPolarAngle = 0.08;
    perspectiveControls.maxPolarAngle = Math.PI / 2 - 0.03;
    perspectiveControls.screenSpacePanning = true;
    perspectiveControls.addEventListener('change', () => {
      perspectiveTarget.copy(perspectiveControls.target);
      if (!suppressControlEvents && currentMode === 'perspective') onChange();
    });
  }

  if (topControls) {
    topControls.enableRotate = false;
    topControls.screenSpacePanning = true;
    topControls.minZoom = 0.4;
    topControls.maxZoom = 6;
    topControls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN };
    topControls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN };
    topControls.addEventListener('change', () => {
      topTarget.copy(topControls.target);
      if (!suppressControlEvents && currentMode === 'top') onChange();
    });
  }

  function applyDragMode(): void {
    if (!perspectiveControls) return;
    const orbit = currentDragMode === 'orbit';
    perspectiveControls.mouseButtons = {
      LEFT: orbit ? MOUSE.ROTATE : MOUSE.PAN,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: orbit ? MOUSE.PAN : MOUSE.ROTATE,
    };
    perspectiveControls.touches = {
      ONE: orbit ? TOUCH.ROTATE : TOUCH.PAN,
      TWO: orbit ? TOUCH.DOLLY_PAN : TOUCH.DOLLY_ROTATE,
    };
  }

  function syncModeControls(): void {
    if (perspectiveControls) perspectiveControls.enabled = currentMode === 'perspective';
    if (topControls) topControls.enabled = currentMode === 'top';
    firstPerson.setEnabled(currentMode === 'first-person');
  }

  function updateTopFrustum(): void {
    const { width, depth, height, diagonal } = roomSpan(room);
    const spanW = width * TOP_PADDING;
    const spanD = depth * TOP_PADDING;
    const halfHeight = Math.max(spanD, spanW / Math.max(aspect, 0.25)) / 2;
    topCamera.top = halfHeight;
    topCamera.bottom = -halfHeight;
    topCamera.right = halfHeight * aspect;
    topCamera.left = -topCamera.right;
    topCamera.near = 0.1;
    topCamera.far = height + diagonal * 4 + 10;
    topCamera.updateProjectionMatrix();
  }

  function resetPerspective(direction = DEFAULT_DIRECTION): void {
    const { diagonal, center } = roomSpan(room);
    const distance = perspectiveDistance(diagonal, aspect);
    suppressControlEvents = true;
    perspectiveTarget.copy(center);
    perspectiveCamera.near = Math.max(0.05, diagonal * 0.01);
    perspectiveCamera.far = Math.max(200, diagonal * (MAX_DISTANCE_FACTOR + 2));
    perspectiveCamera.aspect = aspect;
    perspectiveCamera.position.copy(direction).multiplyScalar(distance).add(center);
    perspectiveCamera.lookAt(center);
    perspectiveCamera.updateProjectionMatrix();
    perspectiveCamera.updateMatrixWorld();
    if (perspectiveControls) {
      perspectiveControls.minDistance = Math.max(0.5, diagonal * 0.22);
      perspectiveControls.maxDistance = diagonal * MAX_DISTANCE_FACTOR;
      perspectiveControls.cursor.copy(center);
      perspectiveControls.maxTargetRadius = diagonal * 0.9;
      perspectiveControls.target.copy(center);
      perspectiveControls.update();
    }
    suppressControlEvents = false;
  }

  function resetTop(): void {
    const { height, diagonal } = roomSpan(room);
    suppressControlEvents = true;
    topTarget.set(0, 0, 0);
    topCamera.zoom = 1;
    topCamera.position.set(0, height + diagonal * 2, 1e-4);
    topCamera.lookAt(topTarget);
    updateTopFrustum();
    topCamera.updateMatrixWorld();
    if (topControls) {
      topControls.cursor.set(0, 0, 0);
      topControls.maxTargetRadius = diagonal;
      topControls.target.copy(topTarget);
      topControls.update();
    }
    suppressControlEvents = false;
  }

  applyDragMode();
  resetPerspective();
  resetTop();
  syncModeControls();

  function activeCamera(): Camera {
    if (currentMode === 'top') return topCamera;
    if (currentMode === 'first-person') return firstPerson.camera;
    return perspectiveCamera;
  }

  return {
    activeCamera,
    mode: () => currentMode,
    dragMode: () => currentDragMode,
    setMode(mode: ViewMode) {
      if (currentMode === mode) return;
      currentMode = mode;
      syncModeControls();
      onChange();
    },
    setDragMode(dragMode: DragMode) {
      currentDragMode = dragMode;
      applyDragMode();
    },
    fit(nextAspect: number) {
      const firstFit = aspect === 1 && nextAspect !== 1;
      aspect = nextAspect;
      perspectiveCamera.aspect = aspect;
      perspectiveCamera.updateProjectionMatrix();
      updateTopFrustum();
      firstPerson.fit(aspect);
      if (firstFit) resetPerspective();
    },
    setRoom(next: RoomDimensions, preservePose = true) {
      const previousDiagonal = roomSpan(room).diagonal;
      room = next;
      const { diagonal, center, height } = roomSpan(room);
      firstPerson.setRoom(room, preservePose);
      if (!preservePose) {
        resetPerspective();
        resetTop();
        return;
      }
      const scale = diagonal / Math.max(previousDiagonal, 0.001);
      suppressControlEvents = true;
      perspectiveCamera.near = Math.max(0.05, diagonal * 0.01);
      perspectiveCamera.far = Math.max(200, diagonal * (MAX_DISTANCE_FACTOR + 2));
      const offset = perspectiveCamera.position.clone().sub(perspectiveTarget).multiplyScalar(scale);
      perspectiveTarget.y = center.y;
      perspectiveCamera.position.copy(perspectiveTarget).add(offset);
      perspectiveCamera.lookAt(perspectiveTarget);
      perspectiveCamera.updateProjectionMatrix();
      perspectiveCamera.updateMatrixWorld();
      if (perspectiveControls) {
        perspectiveControls.minDistance = Math.max(0.5, diagonal * 0.22);
        perspectiveControls.maxDistance = diagonal * MAX_DISTANCE_FACTOR;
        perspectiveControls.cursor.copy(center);
        perspectiveControls.maxTargetRadius = diagonal * 0.9;
        perspectiveControls.target.copy(perspectiveTarget);
        perspectiveControls.update();
      }
      topCamera.position.y = height + diagonal * 2;
      updateTopFrustum();
      topCamera.updateMatrixWorld();
      if (topControls) {
        topControls.maxTargetRadius = diagonal;
        topControls.update();
      }
      suppressControlEvents = false;
    },
    zoom(direction: 1 | -1) {
      if (currentMode === 'first-person') {
        firstPerson.zoom(direction);
        return;
      }
      if (currentMode === 'top') {
        const factor = direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
        topCamera.zoom = MathUtils.clamp(topCamera.zoom * factor, 0.4, 6);
        topCamera.updateProjectionMatrix();
        onChange();
        return;
      }
      const { diagonal } = roomSpan(room);
      const minDistance = Math.max(0.5, diagonal * 0.22);
      const maxDistance = diagonal * MAX_DISTANCE_FACTOR;
      const offset = perspectiveCamera.position.clone().sub(perspectiveTarget);
      const nextLength = MathUtils.clamp(
        offset.length() * (direction > 0 ? 1 / ZOOM_STEP : ZOOM_STEP),
        minDistance,
        maxDistance,
      );
      offset.setLength(nextLength);
      suppressControlEvents = true;
      perspectiveCamera.position.copy(perspectiveTarget).add(offset);
      perspectiveCamera.updateMatrixWorld();
      perspectiveControls?.update();
      suppressControlEvents = false;
      onChange();
    },
    pan(deltaX: number, deltaY: number) {
      if (currentMode === 'first-person') {
        firstPerson.move(deltaY, deltaX);
        return;
      }
      const camera = currentMode === 'top' ? topCamera : perspectiveCamera;
      const target = currentMode === 'top' ? topTarget : perspectiveTarget;
      const controls = currentMode === 'top' ? topControls : perspectiveControls;
      const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      const shift = right.multiplyScalar(deltaX).add(up.multiplyScalar(deltaY));
      suppressControlEvents = true;
      target.add(shift);
      camera.position.add(shift);
      camera.updateMatrixWorld();
      if (controls) {
        controls.target.copy(target);
        controls.update();
      }
      suppressControlEvents = false;
      onChange();
    },
    focusWall(wall: Wall, visibleWalls?: ReadonlySet<Wall>) {
      if (currentMode === 'first-person') {
        firstPerson.focusWall(wall);
        return;
      }
      if (currentMode === 'top' || visibleWalls?.has(wall)) return;
      const distance = perspectiveCamera.position.distanceTo(perspectiveTarget);
      const { center } = roomSpan(room);
      suppressControlEvents = true;
      perspectiveTarget.copy(center);
      perspectiveCamera.position
        .copy(WALL_FOCUS_DIRECTIONS[wall])
        .multiplyScalar(distance)
        .add(center);
      perspectiveCamera.lookAt(center);
      perspectiveCamera.updateMatrixWorld();
      if (perspectiveControls) {
        perspectiveControls.target.copy(center);
        perspectiveControls.update();
      }
      suppressControlEvents = false;
      onChange();
    },
    moveFirstPerson(forward: number, strafe: number) {
      if (currentMode === 'first-person') firstPerson.move(forward, strafe);
    },
    lookFirstPerson(deltaYaw: number, deltaPitch = 0) {
      if (currentMode === 'first-person') firstPerson.look(deltaYaw, deltaPitch);
    },
    holdFirstPerson(direction: MoveDirection, active: boolean) {
      firstPerson.setHeld(direction, active);
    },
    reset() {
      if (currentMode === 'top') {
        resetTop();
        onChange();
      } else if (currentMode === 'first-person') {
        firstPerson.reset();
      } else {
        resetPerspective();
        onChange();
      }
    },
    dispose() {
      perspectiveControls?.dispose();
      topControls?.dispose();
      firstPerson.dispose();
    },
  };
}
