import {
  type Camera,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
  type Vector3Tuple,
} from 'three';
import { wallPoint, type Opening, type Room, type ViewMode, type Wall } from '../models/room';
import { WALL_THICKNESS } from './wall';

export interface RoomMeasurementLabels {
  readonly width: string;
  readonly depth: string;
  readonly height: string;
  readonly door: string;
  readonly window: string;
  readonly formatCm: (centimetres: number) => string;
}

export interface ProjectedMeasurement {
  readonly id: string;
  readonly kind: 'room' | 'opening';
  readonly label: string;
  readonly value: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly labelX: number;
  readonly labelY: number;
}

interface RawSegment {
  readonly id: string;
  readonly kind: 'room' | 'opening';
  readonly label: string;
  readonly value: string;
  readonly start: Vector3Tuple;
  readonly end: Vector3Tuple;
}

const PLAN_OFFSET = 0.24;
const FLOOR_LIFT = 0.03;
const EDGE_MARGIN = 12;

export function projectRoomMeasurements(
  room: Room,
  camera: Camera,
  mode: ViewMode,
  visibleWalls: ReadonlySet<Wall>,
  viewportWidth: number,
  viewportHeight: number,
  labels: RoomMeasurementLabels,
): ProjectedMeasurement[] {
  if (viewportWidth <= 0 || viewportHeight <= 0) return [];
  camera.updateMatrixWorld();

  const segments = [
    ...buildRoomSegments(room, camera, mode, visibleWalls, labels),
    ...buildOpeningSegments(room, mode, visibleWalls, labels),
  ];

  const projected: ProjectedMeasurement[] = [];
  for (const segment of segments) {
    const result = projectSegment(segment, camera, viewportWidth, viewportHeight);
    if (result) projected.push(result);
  }
  return projected;
}

function buildRoomSegments(
  room: Room,
  camera: Camera,
  mode: ViewMode,
  visibleWalls: ReadonlySet<Wall>,
  labels: RoomMeasurementLabels,
): RawSegment[] {
  const x = room.width / 2;
  const z = room.depth / 2;
  const t = WALL_THICKNESS;
  const cm = (metresValue: number) => `${labels.formatCm(metresValue * 100)} cm`;

  if (mode === 'top') {
    const zLine = z + t + PLAN_OFFSET;
    const xLine = x + t + PLAN_OFFSET;
    return [
      {
        id: 'room-width',
        kind: 'room',
        label: labels.width,
        value: cm(room.width),
        start: [-x, FLOOR_LIFT, zLine],
        end: [x, FLOOR_LIFT, zLine],
      },
      {
        id: 'room-depth',
        kind: 'room',
        label: labels.depth,
        value: cm(room.depth),
        start: [xLine, FLOOR_LIFT, -z],
        end: [xLine, FLOOR_LIFT, z],
      },
    ];
  }

  if (mode === 'first-person') {
    const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const zTarget = forward.z <= 0 ? -z + 0.06 : z - 0.06;
    const xTarget = forward.x <= 0 ? -x + 0.06 : x - 0.06;
    return [
      {
        id: 'room-width',
        kind: 'room',
        label: labels.width,
        value: cm(room.width),
        start: [-x + 0.04, FLOOR_LIFT, zTarget],
        end: [x - 0.04, FLOOR_LIFT, zTarget],
      },
      {
        id: 'room-depth',
        kind: 'room',
        label: labels.depth,
        value: cm(room.depth),
        start: [xTarget, FLOOR_LIFT, -z + 0.04],
        end: [xTarget, FLOOR_LIFT, z - 0.04],
      },
      {
        id: 'room-height',
        kind: 'room',
        label: labels.height,
        value: cm(room.height),
        start: [xTarget, 0, zTarget],
        end: [xTarget, room.height, zTarget],
      },
    ];
  }

  const zEdge = !visibleWalls.has('front') ? z : !visibleWalls.has('back') ? -z : z - 0.06;
  const xEdge = !visibleWalls.has('right') ? x : !visibleWalls.has('left') ? -x : x - 0.06;
  const heightZ = visibleWalls.has('back') ? -z : z;
  const heightX = visibleWalls.has('back')
    ? !visibleWalls.has('right')
      ? x
      : -x
    : !visibleWalls.has('left')
      ? -x
      : x;

  return [
    {
      id: 'room-width',
      kind: 'room',
      label: labels.width,
      value: cm(room.width),
      start: [-x, FLOOR_LIFT, zEdge],
      end: [x, FLOOR_LIFT, zEdge],
    },
    {
      id: 'room-depth',
      kind: 'room',
      label: labels.depth,
      value: cm(room.depth),
      start: [xEdge, FLOOR_LIFT, -z],
      end: [xEdge, FLOOR_LIFT, z],
    },
    {
      id: 'room-height',
      kind: 'room',
      label: labels.height,
      value: cm(room.height),
      start: [heightX, 0, heightZ],
      end: [heightX, room.height, heightZ],
    },
  ];
}

function buildOpeningSegments(
  room: Room,
  mode: ViewMode,
  visibleWalls: ReadonlySet<Wall>,
  labels: RoomMeasurementLabels,
): RawSegment[] {
  const result: RawSegment[] = [];
  room.openings.forEach((opening: Opening, index: number) => {
    if (!visibleWalls.has(opening.wall)) return;
    const y = mode === 'top' ? room.height + FLOOR_LIFT : opening.sill + opening.height / 2;
    const v = mode === 'top' ? -WALL_THICKNESS / 2 : FLOOR_LIFT;
    const widthCm = labels.formatCm(opening.width * 100);
    const heightCm = labels.formatCm(opening.height * 100);
    result.push({
      id: `opening-${index}`,
      kind: 'opening',
      label: opening.kind === 'door' ? labels.door : labels.window,
      value: `${widthCm} × ${heightCm} cm`,
      start: wallPoint(room, opening.wall, opening.offset, y, v),
      end: wallPoint(room, opening.wall, opening.offset + opening.width, y, v),
    });
  });
  return result;
}

function cameraNearPlane(camera: Camera): number {
  if (camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera) {
    return Math.max(0.05, camera.near);
  }
  return 0.05;
}

function projectSegment(
  segment: RawSegment,
  camera: Camera,
  width: number,
  height: number,
): ProjectedMeasurement | null {
  const near = cameraNearPlane(camera);
  const aView = new Vector3(...segment.start).applyMatrix4(camera.matrixWorldInverse);
  const bView = new Vector3(...segment.end).applyMatrix4(camera.matrixWorldInverse);

  if (aView.z > -near && bView.z > -near) return null;
  if (aView.z > -near) {
    const t = (-near - aView.z) / (bView.z - aView.z);
    aView.lerp(bView, t);
  } else if (bView.z > -near) {
    const t = (-near - bView.z) / (aView.z - bView.z);
    bView.lerp(aView, t);
  }

  const aNdc = aView.applyMatrix4(camera.projectionMatrix);
  const bNdc = bView.applyMatrix4(camera.projectionMatrix);

  const x1 = (aNdc.x * 0.5 + 0.5) * width;
  const y1 = (-aNdc.y * 0.5 + 0.5) * height;
  const x2 = (bNdc.x * 0.5 + 0.5) * width;
  const y2 = (-bNdc.y * 0.5 + 0.5) * height;

  if (Math.hypot(x2 - x1, y2 - y1) < 10) return null;

  const labelX = (x1 + x2) / 2;
  const labelY = (y1 + y2) / 2;
  if (
    labelX < EDGE_MARGIN ||
    labelX > width - EDGE_MARGIN ||
    labelY < EDGE_MARGIN ||
    labelY > height - EDGE_MARGIN
  ) {
    return null;
  }

  return {
    id: segment.id,
    kind: segment.kind,
    label: segment.label,
    value: segment.value,
    x1: Math.round(x1 * 10) / 10,
    y1: Math.round(y1 * 10) / 10,
    x2: Math.round(x2 * 10) / 10,
    y2: Math.round(y2 * 10) / 10,
    labelX: Math.round(labelX * 10) / 10,
    labelY: Math.round(labelY * 10) / 10,
  };
}
