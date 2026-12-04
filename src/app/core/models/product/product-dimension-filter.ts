export const PRODUCT_DIMENSIONS = [
  {
    value: 'width',
    labelKey: 'common.width',
    descriptionKey: 'common.theAvailableSpaceFromSideToSide',
  },
  {
    value: 'depth',
    labelKey: 'common.depth',
    descriptionKey: 'common.theDistanceFromTheFrontToTheBack',
  },
  {
    value: 'height',
    labelKey: 'common.height',
    descriptionKey: 'common.theAvailableVerticalDistance',
  },
] as const;

export type ProductDimension = (typeof PRODUCT_DIMENSIONS)[number]['value'];

export function findProductDimension(value: string | null | undefined) {
  return PRODUCT_DIMENSIONS.find((dimension) => dimension.value === value);
}

export function parseMaxDimensionCm(value: string | null | undefined): number | null {
  if (!value?.trim()) return null;

  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) && parsedValue >= 1 && parsedValue <= 10000
    ? parsedValue
    : null;
}

export function formatDimensionCm(
  value: number,
  locale = 'es-BO',
  maximumFractionDigits = 1,
): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits,
  }).format(value);
}
