import example from './example-scan.json';
import { parseScan } from './room-scan';
import { outlineArea } from './room-outline';
import { parseProject, projectSnapshot } from './room-project';
import { fitsOutline } from './spatial-layout';

describe('RoomPlan conversion', () => {
  it('centres a rotated scan and measures offsets from inside the room', () => {
    function rotate<T extends { x: number; z: number; yaw: number; y: number }>(p: T) {
      return { ...p, x: p.z + 3, z: 1 - p.x, y: p.y - 1, yaw: p.yaw + Math.PI / 2 };
    }
    const room = parseScan(JSON.stringify({
      ...example, walls: example.walls.map(rotate),
      openings: example.openings.map(rotate), objects: example.objects.map(rotate),
    }));
    expect(room).toMatchObject({ width: 5, depth: 4, height: 2.6 });
    expect(room.openings).toMatchObject([
      { wall: 'back', offset: 1.5, sill: 0.9 },
      { wall: 'left', offset: 0.55, sill: 0 },
    ]);
    expect(room.scanned?.[0].z).toBeCloseTo(-1.45);
    expect(room.scanned?.[0].y).toBeCloseTo(0.4);
  });

  it.each([
    { format: 'future' },
    { objects: [{ ...example.objects[0], depth: -1 }] },
  ])('rejects unsupported geometry or metadata %j', (change) => {
    expect(() => parseScan(JSON.stringify({ ...example, ...change }))).toThrow();
  });

  it('retains the valid detections when optional items overlap or lie outside the scan', () => {
    const room = parseScan(JSON.stringify({
      ...example, openings: [...example.openings, ...example.openings],
      objects: [...example.objects, { ...example.objects[0], x: 30 }],
    }));
    expect(room.omittedScanItems).toBe(3);
    expect(room.openings).toHaveLength(2);
    expect(room.scanned).toHaveLength(3);
  });

  it('reconstructs a shuffled L-shaped scan and preserves a door on the recessed wall', () => {
    const wall = (x: number, z: number, width: number, yaw = 0) =>
      ({ x, z, width, yaw, height: 2.6, y: 1.3 });
    const room = parseScan(JSON.stringify({
      ...example, objects: [],
      walls: [
        wall(3, 0, 6), wall(1, 4, 2), wall(0, 2, 4, Math.PI / 2),
        wall(4, 2, 4), wall(6, 1, 2, -Math.PI / 2), wall(2, 3, 2, Math.PI / 2),
      ],
      openings: [{ ...wall(4, 2, 1), kind: 'door', height: 2.1 }],
    }));
    expect(outlineArea(room.outline!)).toBe(16);
    expect(room.openings[0]).toMatchObject({ kind: 'door', offset: 1.5 });
    expect(room.openings[0].edge).toBeDefined();
    const piece = { footprint: [1,1,1] as const, rotation: 0, scale: 1 };
    expect(fitsOutline(room, { ...piece, position: [1,0,1] })).toBe(false);
    expect(fitsOutline(room, { ...piece, position: [-2,0,1] })).toBe(true);
    const project = projectSnapshot('L', room, room, [], null);
    expect(parseProject(JSON.stringify(project))).toEqual(project);
  });

  it.each([
    { walls: example.walls.slice(1) },
    { walls: [example.walls[0]] },
    { objects: example.objects },
    { openings: example.openings },
    { floors: [[{x:0,z:0}, {x:4,z:0}, {x:3,z:3}, {x:0,z:2}]] },
  ])('preserves incomplete scans across save and restore %j', partial => {
    const room = parseScan(JSON.stringify({ format: example.format, ...partial }));
    expect(room.measuredWalls).toBeDefined();
    const project = projectSnapshot('Partial', room, room, [], null);
    expect(parseProject(JSON.stringify(project))).toEqual(project);
  });

  it('accepts a triangle with a diagonal wall', () => {
    const room = parseScan(JSON.stringify({
      ...example, objects: [], openings: [],
      walls: [
        { ...example.walls[0], x: 0, z: 0, width: 5 },
        { ...example.walls[0], x: -1.6, z: 1.2, width: 3, yaw: -Math.atan2(2.4,1.8) },
        { ...example.walls[0], x: 0.9, z: 1.2, width: 4, yaw: Math.atan2(2.4,3.2) },
      ],
    }));
    expect(outlineArea(room.outline!)).toBeCloseTo(6);
  });
});
