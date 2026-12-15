export const depthSize = 294;
export const depthPixels = depthSize * depthSize;

export type DepthRequest =
  | { type: 'start'; baseUrl: string }
  | { type: 'frame'; pixels: Uint8ClampedArray };

export type DepthResponse =
  | { type: 'ready' }
  | { type: 'depth'; meters: Float32Array }
  | { type: 'unsupported' | 'error' };

// Hypersim ViT-S expects planar RGB with ImageNet normalization.
export function normalizeFrame(pixels: Uint8ClampedArray, input: Float32Array): void {
  const area = input.length / 3;
  for (let i = 0, p = 0; i < area; i++, p += 4) {
    if (pixels[p + 3] === 0) {
      input[i] = input[i + area] = input[i + 2 * area] = 0;
      continue;
    }
    input[i] = (pixels[p] / 255 - 0.485) / 0.229;
    input[i + area] = (pixels[p + 1] / 255 - 0.456) / 0.224;
    input[i + 2 * area] = (pixels[p + 2] / 255 - 0.406) / 0.225;
  }
}
