import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { anchorsLayer } from '@features/ar-anchors/anchors';
import { libraryLayer } from '@features/ar-library/library';
import { positionsLayer } from '@features/ar-positions/positions';
import { demoModels } from './demo-models';
import { packUsdz } from './usdz-package';

function checkEntries(bytes: Uint8Array, names: string[]): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = unzipSync(bytes);
  expect(Object.keys(entries)).toEqual(names);
  let offset = 0;
  for (const name of names) {
    expect(view.getUint32(offset, true)).toBe(0x04034b50);
    expect(view.getUint16(offset + 8, true)).toBe(0);
    const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
    expect(start % 64).toBe(0);
    offset = start + entries[name].byteLength;
  }
}

describe('Quick Look packages', () => {
  it('aligns the root layer and nested models without changing their contents', () => {
    const models = demoModels();
    const scene = packUsdz(libraryLayer(), models);
    checkEntries(scene, ['scene.usda', 'A.usdz', 'B.usdz']);
    const files = unzipSync(scene);
    for (const [i, name] of ['A.usdz', 'B.usdz'].entries()) {
      checkEntries(files[name], ['scene.usda']);
      expect(files[name]).toEqual(models[i]);
    }
  });

  it('lists both assets without offering a mutually exclusive variant set', () => {
    expect(libraryLayer()).toContain('asset[] assetLibrary = [@A.usdz@, @B.usdz@]');
    expect(libraryLayer()).not.toContain('variantSet');
  });

  it('places the two anchors at the root on opposite sides of the origin', () => {
    const layer = anchorsLayer(1.6);
    expect(layer.match(/^def Xform "[AB]"/gm)).toHaveLength(2);
    expect(layer.match(/planeAnchoring:alignment = "horizontal"/g)).toHaveLength(2);
    expect(layer).toContain('(-0.8, 0, 0)');
    expect(layer).toContain('(0.8, 0, 0)');
  });

  it('keeps each model referenced once while changing only its own transform', () => {
    const layer = positionsLayer(1, { center: 'Center', forward: 'Forward', back: 'Back' });
    for (const id of ['A', 'B']) {
      expect(layer.split(`@${id}.usdz@`)).toHaveLength(2);
      expect(layer.split(`over "${id}"`)).toHaveLength(4);
      expect(layer).toContain(`string ${id} = "Center"`);
    }
    expect(layer.match(/bool spatialEditable = 1/g)).toHaveLength(2);
  });
});
