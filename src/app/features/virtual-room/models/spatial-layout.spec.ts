import { EMPTY_ROOM, WALLS, wallPoint, type Room } from './room';
import type { PlacedFurniture } from './room-furniture';
import { freePositions, inspectLayout } from './spatial-layout';

function piece(id: string, x: number, z: number, y = 0): PlacedFurniture {
  return {
    instanceId: id,
    product: { id, modelUrl: 'desk.glb', price: 1, title: id, currencyCode: 'BOB', primaryImage: null },
    position: [x, y, z], footprint: [1, 1, 1], rotation: 0, scale: 1, locked: false,
  };
}

describe('Room geometry', () => {
  const desk = piece('desk', 0, 0);

  it('measures surface clearance in three dimensions and permits touching faces', () => {
    const layout = inspectLayout(EMPTY_ROOM, [desk, piece('a', 1.3, 1.4, 2), piece('b', 0, 0, 1)], 'desk');
    expect(layout.conflicts).toEqual([]);
    expect(layout.distances[0]).toEqual({ index: 2, metres: 0 });
    expect(layout.distances[1].metres).toBeCloseTo(Math.hypot(0.5, 1));
    expect(inspectLayout(EMPTY_ROOM, [desk, piece('b', 0, 0, 0.99)]).conflicts).toHaveLength(1);
  });

  it('rejects false positives from axis-aligned bounds of diagonal furniture', () => {
    const a = { ...desk, rotation: 45, footprint: [2, 1, 0.2] as const };
    const b = { ...a, instanceId: 'copy', position: [0.3, 0, 0.3] as const, locked: true };
    const result = inspectLayout(EMPTY_ROOM, [a, b], 'desk');
    expect(result.conflicts).toEqual([]);
    expect(result.distances[0].metres).toBeCloseTo(Math.SQRT2 * 0.3 - 0.2);
    expect(inspectLayout(EMPTY_ROOM, [a, { ...b, rotation: -45 }]).conflicts).toHaveLength(1);
  });

  it.each(WALLS)('protects the inside of a door on the %s wall and ignores windows', (wall) => {
    const door = { wall, offset: 0.2, width: 1, height: 2, sill: 0, kind: 'door' } as const;
    const room: Room = { ...EMPTY_ROOM, openings: [door, { ...door, kind: 'window' }] };
    const chair = { ...desk, position: wallPoint(room, wall, 0.7, 0, 0.5) };
    expect(inspectLayout(room, [chair]).conflicts).toEqual([{ first: 0, second: 0, kind: 'blockedDoor' }]);
    const positions = freePositions(room, chair, [desk], 5);
    expect(positions.length).toBeGreaterThan(0);
    for (const { x, z } of positions) {
      const placed = piece('chair', x, z);
      expect(inspectLayout(room, [desk, placed]).conflicts).toEqual([]);
      expect(Math.abs(x)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(z)).toBeLessThanOrEqual(1);
    }
  });

  it('returns no suggestions when the only possible position is occupied', () => {
    const room = { ...EMPTY_ROOM, width: 1, depth: 1 };
    expect(freePositions(room, desk, [desk])).toEqual([]);
    expect(freePositions(room, { ...desk, scale: 2 }, [])).toEqual([]);
  });
});
