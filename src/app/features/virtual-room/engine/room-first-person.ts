import { MathUtils, PerspectiveCamera } from 'three';
import type { RoomDimensions, Wall } from '../models/room';
import { insideOutline, segment, type Outline } from '../models/room-outline';

type WalkableRoom = RoomDimensions & { readonly outline?: Outline };

export type MoveDirection = 'forward' | 'backward' | 'left' | 'right';

const DEFAULT_FOV = 65;
const MIN_FOV = 35;
const MAX_FOV = 85;
const MAX_PITCH = 1.3;
const LOOK_SENSITIVITY = 0.004;
const WALK_SPEED = 2.2;

const KEY_DIRECTIONS: Readonly<Record<string, MoveDirection>> = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'backward',
  ArrowDown: 'backward',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

function wallMargin(room: RoomDimensions): number {
  return Math.min(0.28, room.width / 4, room.depth / 4);
}

function eyeHeight(room: RoomDimensions): number {
  return Math.min(1.6, room.height * 0.72);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export function createFirstPersonNavigation(
  roomInput: WalkableRoom,
  canvas: HTMLElement | null,
  onChange: () => void,
) {
  let room = roomInput;
  let enabled = false;
  let yaw = 0;
  let pitch = 0;
  let drag: { id: number; x: number; y: number } | null = null;
  let frameId: number | null = null;
  let lastTimestamp = 0;
  const held = new Set<MoveDirection>();

  const camera = new PerspectiveCamera(DEFAULT_FOV, 1, 0.05, 500);
  camera.rotation.order = 'YXZ';

  function syncCamera(): void {
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function clampPosition(): void {
    const margin = wallMargin(room);
    const maxX = Math.max(0, room.width / 2 - margin);
    const maxZ = Math.max(0, room.depth / 2 - margin);
    camera.position.x = MathUtils.clamp(camera.position.x, -maxX, maxX);
    camera.position.y = eyeHeight(room);
    camera.position.z = MathUtils.clamp(camera.position.z, -maxZ, maxZ);
  }

  function resetPose(): void {
    yaw = 0;
    pitch = 0;
    camera.fov = DEFAULT_FOV;
    const maxZ = Math.max(0, room.depth / 2 - wallMargin(room));
    camera.position.set(0, eyeHeight(room), Math.min(room.depth * 0.25, maxZ));
    if (room.outline && !insideOutline(room.outline, camera.position)) {
      for (let i = 0; i < room.outline.length; i++) {
        const { a, b, ux, uz } = segment(room.outline, i);
        camera.position.x = (a.x + b.x) / 2 - uz * wallMargin(room);
        camera.position.z = (a.z + b.z) / 2 + ux * wallMargin(room);
        if (insideOutline(room.outline, camera.position)) break;
      }
    }
    syncCamera();
  }

  function move(forward: number, strafe: number): void {
    const { x, z } = camera.position;
    camera.position.x += -Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    camera.position.z += -Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    clampPosition();
    if (room.outline && !insideOutline(room.outline, camera.position)) {
      camera.position.set(x, camera.position.y, z);
    }
    syncCamera();
    onChange();
  }

  function stopLoop(): void {
    if (frameId !== null) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }
    lastTimestamp = 0;
  }

  function stepFrame(timestamp: number): void {
    frameId = null;
    if (!enabled || held.size === 0) {
      lastTimestamp = 0;
      return;
    }
    const dt = lastTimestamp ? Math.min(0.05, (timestamp - lastTimestamp) / 1000) : 1 / 60;
    lastTimestamp = timestamp;
    const forward = (held.has('forward') ? 1 : 0) - (held.has('backward') ? 1 : 0);
    const strafe = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    if (forward || strafe) {
      const length = Math.hypot(forward, strafe);
      move((forward / length) * WALK_SPEED * dt, (strafe / length) * WALK_SPEED * dt);
    }
    frameId = requestAnimationFrame(stepFrame);
  }

  function setHeld(direction: MoveDirection, active: boolean): void {
    if (active && enabled) {
      held.add(direction);
      if (frameId === null) frameId = requestAnimationFrame(stepFrame);
    } else {
      held.delete(direction);
      if (held.size === 0) stopLoop();
    }
  }

  function clearHeld(): void {
    held.clear();
    stopLoop();
  }

  const onPointerDown = (event: PointerEvent) => {
    if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas?.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!enabled || !drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    yaw += dx * LOOK_SENSITIVITY;
    pitch = MathUtils.clamp(pitch + dy * LOOK_SENSITIVITY, -MAX_PITCH, MAX_PITCH);
    syncCamera();
    onChange();
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    canvas?.releasePointerCapture?.(event.pointerId);
    drag = null;
  };

  const onWheel = (event: WheelEvent) => {
    if (!enabled) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1 : -1);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!enabled || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isEditableElement(event.target)) return;
    const direction = KEY_DIRECTIONS[event.code];
    if (!direction) return;
    event.preventDefault();
    setHeld(direction, true);
  };

  const onKeyUp = (event: KeyboardEvent) => {
    const direction = KEY_DIRECTIONS[event.code];
    if (direction) setHeld(direction, false);
  };

  function zoom(direction: 1 | -1): void {
    camera.fov = MathUtils.clamp(camera.fov - direction * 6, MIN_FOV, MAX_FOV);
    syncCamera();
    onChange();
  }

  if (canvas) {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeld);
  }

  resetPose();

  return {
    camera,
    setEnabled(next: boolean) {
      enabled = next;
      if (!next) {
        drag = null;
        clearHeld();
      }
    },
    fit(aspect: number) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    setRoom(next: WalkableRoom, preservePose: boolean) {
      room = next;
      camera.far = Math.max(200, Math.hypot(next.width, next.depth, next.height) * 4);
      if (preservePose) {
        clampPosition();
        syncCamera();
      } else {
        resetPose();
      }
    },
    look(deltaYaw: number, deltaPitch = 0) {
      yaw += deltaYaw;
      pitch = MathUtils.clamp(pitch + deltaPitch, -MAX_PITCH, MAX_PITCH);
      syncCamera();
      onChange();
    },
    move,
    setHeld,
    zoom,
    focusWall(wall: Wall) {
      const wallYaw: Record<Wall, number> = {
        back: 0,
        left: Math.PI / 2,
        front: Math.PI,
        right: -Math.PI / 2,
      };
      yaw = wallYaw[wall];
      pitch = 0;
      syncCamera();
      onChange();
    },
    reset() {
      clearHeld();
      resetPose();
      onChange();
    },
    dispose() {
      clearHeld();
      if (!canvas) return;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeld);
    },
  };
}
