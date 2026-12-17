import type { RoomProductItem } from '../models/room-furniture';
import { FurnitureEditor } from './furniture-editor';

const desk: RoomProductItem = {
  id: 'desk',
  title: 'Desk',
  modelUrl: 'https://example.test/desk.glb',
  price: 800,
  currencyCode: 'BOB',
  primaryImage: null,
};

describe('FurnitureEditor', () => {
  let editor: FurnitureEditor;

  beforeEach(() => {
    editor = new FurnitureEditor();
    editor.add(desk, [1, 0.8, 0.5]);
  });

  it('accumulates small wheel movements and undoes each scroll gesture independently', () => {
    editor.rotateByWheel(0.3, 0);
    editor.rotateByWheel(0.3, 20);
    expect(editor.selected()?.rotation).toBe(1);
    editor.rotateByWheel(5, 60);
    editor.rotateByWheel(5, 500);
    expect(editor.selected()?.rotation).toBe(11);
    editor.undo();
    expect(editor.selected()?.rotation).toBe(6);
    editor.undo();
    expect(editor.selected()?.rotation).toBe(0);
    editor.redo();
    expect(editor.selected()?.rotation).toBe(6);
  });

  it('duplicates the edited piece with independent transforms and a unique identity', () => {
    editor.adjust('rotation', 90);
    editor.adjust('elevation', 20);
    editor.adjust('scale', 125);
    const original = editor.selected()!;
    editor.duplicate();
    const copy = editor.selected()!;
    expect(copy.instanceId).not.toBe(original.instanceId);
    expect(copy.position).not.toEqual(original.position);
    expect(copy.position[1]).toBe(0.2);
    expect(copy.rotation).toBe(90);
    expect(copy.scale).toBe(1.25);
    editor.adjust('scale', 100);
    editor.move(1, 0);
    expect(editor.items()[0]).toBe(original);
    expect(editor.selected()?.position).toEqual([1, 0.2, 0]);
  });

  it('groups a drag into one undo step, cancels an unfinished edit and clears stale redo', () => {
    editor.begin();
    editor.move(0.2, 0.3);
    editor.move(1, 0.6);
    editor.finish();
    editor.undo();
    expect(editor.selected()?.position).toEqual([0, 0, 0]);
    editor.redo();
    expect(editor.selected()?.position).toEqual([1, 0, 0.6]);
    editor.begin();
    editor.adjust('scale', 25);
    editor.finish(true);
    expect(editor.selected()?.scale).toBe(1);
    editor.undo();
    editor.adjust('rotation', 15);
    expect(editor.canRedo()).toBe(false);
    editor.clear();
    expect(editor.items()).toEqual([]);
    expect(editor.canUndo()).toBe(false);
  });

  it('keeps locked pieces out of selection, transformations and removal until unlocked', () => {
    const id = editor.selected()!.instanceId;
    editor.toggleLock(id);
    editor.select(id);
    editor.move(1, 0);
    editor.adjust('scale', 75);
    editor.remove(id);
    expect(editor.selected()).toBeUndefined();
    expect(editor.items()[0]).toMatchObject({ locked: true, scale: 1, position: [0, 0, 0] });
    editor.toggleLock(id);
    expect(editor.selected()?.instanceId).toBe(id);
    editor.remove(id);
    editor.undo();
    expect(editor.selected()?.instanceId).toBe(id);
    editor.redo();
    expect(editor.items()).toHaveLength(0);
  });

  it('uses the rotated and scaled bounds when moving, resizing and restoring history', () => {
    editor.adjust('rotation', 90);
    editor.adjust('scale', 200);
    editor.adjust('elevation', 200);
    editor.move(10, -10);
    expect(editor.selected()?.position).toEqual([1.5, 1, -0.5]);
    editor.resize({ width: 2, height: 2, depth: 2 });
    expect(editor.selected()?.position[0]).toBeCloseTo(0.5);
    expect(editor.selected()?.position[1]).toBeCloseTo(0.4);
    expect(editor.selected()?.position[2]).toBe(0);
    editor.undo();
    editor.redo();
    expect(editor.selected()?.position[0]).toBeCloseTo(0.5);
  });
});
