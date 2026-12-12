import type { ProductDimensions } from './product';

const MILLIMETERS_PER_CM = 10;
const CENTIMETERS_PER_UNIT = { cm: 1, m: 100, in: 2.54 } as const;
export const DIMENSION_STEP_CM = 1 / MILLIMETERS_PER_CM;

export function hasMillimeterPrecision(value: number): boolean {
  return Number.isInteger(value * MILLIMETERS_PER_CM);
}

/** Convert legacy listings to the nearest millimeter without changing the source data. */
export function normalizePublishedDimensions(
  dimensions: ProductDimensions | null | undefined,
): ProductDimensions | null {
  if (!dimensions || typeof dimensions.unit !== 'string') return null;
  const unit = dimensions.unit.trim().toLowerCase();
  if (!Object.hasOwn(CENTIMETERS_PER_UNIT, unit)) return null;
  const factor = CENTIMETERS_PER_UNIT[unit as keyof typeof CENTIMETERS_PER_UNIT];
  const width = measurementCm(dimensions.width, factor);
  const depth = measurementCm(dimensions.depth, factor);
  const height = measurementCm(dimensions.height, factor);
  if (width === null || depth === null || height === null) return null;
  return { width, depth, height, unit: 'cm' };
}

function measurementCm(value: unknown, factor: number): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const cm = Number(value) * factor;
  if (!Number.isFinite(cm) || cm < DIMENSION_STEP_CM) return null;
  return Math.round(cm * MILLIMETERS_PER_CM) / MILLIMETERS_PER_CM;
}
