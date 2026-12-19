import { EMPTY_ROOM, TEMPLATES, type Opening } from './room';
import { centimetres, dimensionError, metres, openingError } from './room-validation';

describe('Room validation', () => {
  it('converts between centimetre input strings and metres with up to one decimal', () => {
    expect(metres('400')).toBe(4);
    expect(metres(' 325.5 ')).toBe(3.255);
    expect(metres('325,5')).toBe(3.255);
    expect(metres('0')).toBe(0);
    expect(Number.isNaN(metres(''))).toBe(true);
    expect(Number.isNaN(metres('-50'))).toBe(true);
    expect(Number.isNaN(metres('100.25'))).toBe(true);
    expect(Number.isNaN(metres('400cm'))).toBe(true);
    expect(centimetres(3.255)).toBe('325.5');
    expect(centimetres(4)).toBe('400');
  });

  it('keeps every predefined initial room template valid', () => {
    for (const room of Object.values(TEMPLATES)) {
      expect(dimensionError(room, room.openings)).toBeNull();
      room.openings.forEach((opening, index) => {
        const others = room.openings.filter((_, i) => i !== index);
        expect(openingError(room, opening, others)).toBeNull();
      });
    }
  });

  it('validates room dimension bounds and detects conflicts with existing openings', () => {
    expect(dimensionError({ width: 1, depth: 1, height: 1 }, [])).toBeNull();
    expect(dimensionError({ width: 100, depth: 100, height: 100 }, [])).toBeNull();
    expect(dimensionError({ width: 0.999, depth: 3, height: 2.6 }, [])).toBe(
      'virtualRoom.invalidRoom',
    );
    expect(dimensionError({ width: 100.001, depth: 3, height: 2.6 }, [])).toBe(
      'virtualRoom.invalidRoom',
    );
    expect(dimensionError({ width: NaN, depth: 3, height: 2.6 }, [])).toBe(
      'virtualRoom.invalidRoom',
    );

    const windowOnBack: Opening = {
      kind: 'window',
      wall: 'back',
      offset: 2,
      width: 1.5,
      height: 1.2,
      sill: 1,
    };
    expect(dimensionError({ width: 3.5, depth: 3, height: 2.2 }, [windowOnBack])).toBeNull();
    expect(dimensionError({ width: 3.4, depth: 3, height: 2.6 }, [windowOnBack])).toBe(
      'virtualRoom.resizeConflict',
    );
    expect(dimensionError({ width: 4, depth: 3, height: 2.1 }, [windowOnBack])).toBe(
      'virtualRoom.resizeConflict',
    );
  });

  it('validates opening bounds, wall fit, and overlaps while allowing touching edges', () => {
    const door: Opening = {
      kind: 'door',
      wall: 'back',
      offset: 0.3,
      width: 0.9,
      height: 2.1,
      sill: 0,
    };
    expect(openingError(EMPTY_ROOM, door, [])).toBeNull();
    expect(openingError(EMPTY_ROOM, { ...door, width: 0.099 }, [])).toBe(
      'virtualRoom.invalidOpening',
    );
    expect(openingError(EMPTY_ROOM, { ...door, offset: -0.01 }, [])).toBe(
      'virtualRoom.invalidOpening',
    );
    expect(openingError(EMPTY_ROOM, { ...door, offset: 3.2 }, [])).toBe('virtualRoom.outside');
    expect(openingError(EMPTY_ROOM, { ...door, height: 2.7 }, [])).toBe('virtualRoom.outside');

    const touchingWindow: Opening = {
      kind: 'window',
      wall: 'back',
      offset: 1.2,
      width: 1.2,
      height: 1.1,
      sill: 0.9,
    };
    expect(openingError(EMPTY_ROOM, touchingWindow, [door])).toBeNull();

    const overlappingWindow: Opening = { ...touchingWindow, offset: 1.1 };
    expect(openingError(EMPTY_ROOM, overlappingWindow, [door])).toBe('virtualRoom.overlap');

    const oppositeWallWindow: Opening = { ...overlappingWindow, wall: 'front' };
    expect(openingError(EMPTY_ROOM, oppositeWallWindow, [door])).toBeNull();
  });
});
