import { zipSync, type Zippable } from 'three/addons/libs/fflate.module.js';

export type ModelPair = readonly [Uint8Array, Uint8Array];

export function packUsdz(layer: string, models?: ModelPair): Uint8Array<ArrayBuffer> {
  const files: Zippable = {};
  let offset = 0;

  function append(name: string, bytes: Uint8Array): void {
    // Stored ZIP entry: local header, ASCII name, then an extra field for 64-byte alignment.
    const start = offset + 30 + name.length + 4;
    const padding = (64 - start % 64) % 64;
    files[name] = [bytes, { extra: { 0x1986: new Uint8Array(padding) } }];
    offset = start + padding + bytes.byteLength;
  }

  // fflate checks instanceof Uint8Array. TextEncoder may belong to another JS realm.
  append('scene.usda', Uint8Array.from(new TextEncoder().encode(layer)));
  if (models) {
    append('A.usdz', models[0]);
    append('B.usdz', models[1]);
  }
  return zipSync(files, { level: 0 });
}
