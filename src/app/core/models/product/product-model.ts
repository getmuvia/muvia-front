import type { ProductAsset } from './product';

export function findProductModel(
  assets: readonly ProductAsset[] | undefined,
  format: 'gltf' | 'usdz',
): ProductAsset | undefined {
  return assets?.find((asset) => {
    if (asset.type !== 'model_3d') return false;
    const modelFormat = asset.metadata?.['format'];
    return modelFormat === format || (format === 'gltf' && modelFormat === 'glb');
  });
}
