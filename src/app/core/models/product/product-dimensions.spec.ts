import type { ProductDimensions } from '@core/models/product/product';
import { normalizePublishedDimensions } from './product-dimensions';

describe('Published product dimensions', () => {
  const dimensions = { width: 140, depth: 60, height: 75, unit: 'cm' };

  it('converts meter measurements to centimeters without changing the source object', () => {
    const source = {
      width: '1.4',
      depth: '0.6',
      height: '0.75',
      unit: ' m ',
    } as unknown as ProductDimensions;
    expect(normalizePublishedDimensions(source)).toEqual(dimensions);
    expect(source.unit).toBe(' m ');
  });

  it('converts inches and rounds all axes to the nearest millimeter', () => {
    expect(normalizePublishedDimensions({ width: 50, depth: 24, height: 30, unit: 'in' }))
      .toEqual({ width: 127, depth: 61, height: 76.2, unit: 'cm' });
  });

  it.each([
    null,
    undefined,
    { ...dimensions, width: 0 },
    { ...dimensions, depth: -1 },
    { ...dimensions, height: NaN },
    { ...dimensions, width: Infinity },
    { ...dimensions, unit: '' },
    { ...dimensions, unit: 'px' },
    { ...dimensions, unit: undefined },
    { ...dimensions, width: true },
    { ...dimensions, depth: null },
  ])('does not invent measurements for incomplete catalog data: %j', (value) => {
    expect(normalizePublishedDimensions(value as ProductDimensions | null | undefined)).toBeNull();
  });
});
