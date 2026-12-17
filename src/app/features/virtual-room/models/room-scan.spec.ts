import example from './example-scan.json';
import { parseScan } from './room-scan';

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
    { walls: example.walls.slice(1) },
    { openings: [...example.openings, ...example.openings] },
    { objects: [{ ...example.objects[0], depth: -1 }] },
    { objects: [{ ...example.objects[0], x: 30 }] },
  ])('rejects unsupported geometry or metadata %j', (change) => {
    expect(() => parseScan(JSON.stringify({ ...example, ...change }))).toThrow();
  });
});
