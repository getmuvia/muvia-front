import { TEMPLATES, WALLS, type Room } from '../models/room';
import { createRoomNavigation } from './room-camera';
import { projectRoomMeasurements, type RoomMeasurementLabels } from './room-measurements';

const labels: RoomMeasurementLabels = {
  width: 'Ancho',
  depth: 'Profundidad',
  height: 'Alto',
  door: 'Puerta',
  window: 'Ventana',
  formatCm: (value) => String(Math.round(value * 10) / 10),
};

describe('Projected room measurements', () => {
  it('projects room dimensions and only openings on visible walls in perspective mode', () => {
    const room: Room = {
      ...TEMPLATES.bedroom,
      openings: [
        ...TEMPLATES.bedroom.openings,
        { kind: 'window', wall: 'front', offset: 0.8, width: 1.2, height: 1.1, sill: 0.9 },
      ],
    };
    const nav = createRoomNavigation(room);
    nav.fit(1);

    const projected = projectRoomMeasurements(
      room,
      nav.activeCamera(),
      'perspective',
      new Set(['back', 'left']),
      800,
      800,
      labels,
    );

    const ids = projected.map((item) => item.id);
    expect(ids).toContain('room-width');
    expect(ids).toContain('room-depth');
    expect(ids).toContain('room-height');
    expect(ids).toContain('opening-0');
    expect(ids).toContain('opening-1');
    expect(ids).not.toContain('opening-2');
    nav.dispose();
  });

  it('projects exterior plan dimensions and all wall openings in top view without vertical height', () => {
    const room = TEMPLATES.office;
    const nav = createRoomNavigation(room);
    nav.fit(1);
    nav.setMode('top');

    const projected = projectRoomMeasurements(
      room,
      nav.activeCamera(),
      'top',
      new Set(WALLS),
      800,
      800,
      labels,
    );

    const ids = projected.map((item) => item.id);
    expect(ids).toContain('room-width');
    expect(ids).toContain('room-depth');
    expect(ids).not.toContain('room-height');
    expect(projected.filter((item) => item.kind === 'opening').length).toBe(3);
    nav.dispose();
  });

  it('clips segments cleanly against the near plane in first-person view', () => {
    const room = TEMPLATES.bedroom;
    const nav = createRoomNavigation(room);
    nav.fit(16 / 9);
    nav.setMode('first-person');

    const projected = projectRoomMeasurements(
      room,
      nav.activeCamera(),
      'first-person',
      new Set(WALLS),
      900,
      500,
      labels,
    );

    expect(projected.length).toBeGreaterThan(0);
    for (const item of projected) {
      expect(Number.isFinite(item.x1)).toBe(true);
      expect(Number.isFinite(item.y1)).toBe(true);
      expect(item.labelX).toBeGreaterThanOrEqual(12);
      expect(item.labelX).toBeLessThanOrEqual(888);
    }
    nav.dispose();
  });
});
