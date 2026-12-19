import { EMPTY_ROOM, TEMPLATES } from './room';
import { parseProject, projectSnapshot } from './room-project';
import example from './example-scan.json';
import { parseScan } from './room-scan';

describe('Room projects', () => {
  const original = parseScan(JSON.stringify(example));
  const project = projectSnapshot('Studio', TEMPLATES.office, original, [{
    product: {
      id: 'chair', title: 'Chair', currencyCode: 'BOB', price: 420,
      primaryImage: null, modelUrl: 'https://example.test/private.glb',
    },
    instanceId: 'chair-1', footprint: [1, 1, 1], position: [1, 0, 0],
    scale: 0.75, locked: true, rotation: 25,
  }], 600);

  it('round trips scans and locked placements without sharing asset URLs', () => {
    const json = JSON.stringify(project);
    expect(json).not.toContain('private.glb');
    expect(parseProject(json)).toEqual(project);
  });

  it.each([
    { format: 'v2' },
    { budget: -1 },
    { room: { ...EMPTY_ROOM, width: 0 } },
    { original: { ...original, scanned: [{}] } },
    { room: { ...EMPTY_ROOM, openings: [{ ...TEMPLATES.office.openings[0], offset: 100 }] } },
    { items: [{ ...project.items[0], position: [0, 0] }] },
    { items: [{ ...project.items[0], product: { ...project.items[0].product, id: '../other' } }] },
  ])('rejects invalid project data %j', change => {
    expect(() => parseProject(JSON.stringify({ ...project, ...change }))).toThrow();
  });
});
