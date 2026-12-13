import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import type { ProductSummary } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { ArSpace } from './ar-space';

function product(id: string): ProductSummary {
  return {
    id, title: id, category: null, price: 100, currencyCode: 'BOB',
    primaryImage: { url: `https://example.test/${id}.jpg`, alt: null },
  };
}

function asset(format: string) {
  return { type: 'model_3d', metadata: { format }, url: `https://example.test/item.${format}` };
}

describe('ArSpace', () => {
  let fixture: ComponentFixture<ArSpace>;
  let page: ArSpace;
  const searchProducts = vi.fn();
  const getProductById = vi.fn();

  beforeEach(async () => {
    searchProducts.mockReset().mockReturnValue(of({
      data: [product('desk'), product('chair')], total: 8, page: 1, totalPages: 2, limit: 6,
    }));
    getProductById.mockReset().mockReturnValue(of({ assets: [asset('usdz'), asset('glb')] }));
    TestBed.configureTestingModule({
      imports: [ArSpace],
      providers: [
        { provide: ProductService, useValue: { searchProducts, getProductById } },
        { provide: MarketService, useValue: { selectedMarket: signal({ code: 'BO' }), locale: signal('es-BO') } },
      ],
    });
    fixture = TestBed.createComponent(ArSpace);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    page.platform.set('webxr');
  });

  it('fetches details only on selection and keeps a single model per product', async () => {
    expect(getProductById).not.toHaveBeenCalled();
    expect(searchProducts).toHaveBeenCalledWith(
      { search: '', page: 1, marketCode: 'BO', limit: 6, requireImage: true },
      { errorFeedback: 'local' },
    );
    await page.add(product('desk'));
    await page.add(product('desk'));
    await page.add(product('chair'));
    expect(getProductById).toHaveBeenCalledTimes(2);
    expect(page.items().map((item) => item.id)).toEqual(['desk', 'chair']);
    expect(page.items()[0].modelUrl).toMatch(/\.glb$/);

    page.remove('desk');
    expect(page.items().map((item) => item.id)).toEqual(['chair']);
  });

  it('toggles each catalog card without fetching or removing another selected product', async () => {
    const root: HTMLElement = fixture.nativeElement;
    const [desk, chair] = root.querySelectorAll<HTMLButtonElement>('app-ar-catalog button[aria-pressed]');
    desk.click();
    await fixture.whenStable();
    chair.click();
    await fixture.whenStable();
    expect(desk.getAttribute('aria-pressed')).toBe('true');
    expect(chair.getAttribute('aria-pressed')).toBe('true');

    desk.click();
    await fixture.whenStable();
    expect(desk.getAttribute('aria-pressed')).toBe('false');
    expect(chair.getAttribute('aria-pressed')).toBe('true');
    expect(page.items().map((item) => item.id)).toEqual(['chair']);
    chair.click();
    await fixture.whenStable();
    expect(page.items()).toEqual([]);
    expect(getProductById).toHaveBeenCalledTimes(2);
  });

  it('preserves the selection across a catalog search', async () => {
    await page.add(product('desk'));
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector('input')!;
    input.value = '  chair  ';
    input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(searchProducts).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: 'chair', page: 1 }), { errorFeedback: 'local' },
    );
    expect(page.items()[0].id).toBe('desk');
  });

  it('opens the original USDZ directly in Quick Look and handles its return action', async () => {
    page.platform.set('quick-look');
    await page.add(product('desk'));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const link = root.querySelector<HTMLAnchorElement>('a[rel=ar]')!;
    expect(link.href).toContain('https://example.test/item.usdz#callToAction=');
    expect(link.href).not.toContain('allowsContentScaling=0');
    expect(link.childElementCount).toBe(1);
    expect(link.firstElementChild?.tagName).toBe('IMG');
    link.dispatchEvent(new MessageEvent('message', { data: '_apple_ar_quicklook_button_tapped' }));
    expect(document.activeElement).toBe(root.querySelector('section h2'));
    expect(page.items()[0].id).toBe('desk');
  });

  it('switches from the single Quick Look link to the camera and back on iOS', async () => {
    page.platform.set('quick-look');
    const root: HTMLElement = fixture.nativeElement;
    await page.add(product('desk'));
    await page.add(product('chair'));
    fixture.detectChanges();
    expect(root.querySelector('a[rel=ar]')).toBeNull();
    expect(root.querySelector('app-camera-room')).not.toBeNull();
    expect(page.items().every((item) => item.modelUrl?.endsWith('.glb'))).toBe(true);
    page.remove('chair');
    fixture.detectChanges();
    expect(root.querySelector('app-camera-room')).toBeNull();
    expect(root.querySelector('a[rel=ar]')).not.toBeNull();
  });

  it('allows a USDZ-only item on its own and explains why it cannot share the camera', async () => {
    page.platform.set('quick-look');
    getProductById.mockReturnValueOnce(of({ assets: [asset('usdz')] }));
    await page.add(product('desk'));
    await page.add(product('chair'));
    expect(page.message()).toBe('arSpace.needsGlb');
    expect(page.items().map((item) => item.id)).toEqual(['desk']);
    page.remove('desk');
    await page.add(product('chair'));
    getProductById.mockReturnValueOnce(of({ assets: [asset('usdz')] }));
    await page.add(product('desk'));
    expect(page.message()).toBe('arSpace.needsGlb');
    expect(page.items().map((item) => item.id)).toEqual(['chair']);
  });

  it('rejects incompatible products and recovers after a detail error', async () => {
    getProductById.mockReturnValueOnce(of({ assets: [asset('usdz')] }));
    await page.add(product('desk'));
    expect(page.message()).toBe('arSpace.noModel');
    getProductById.mockReturnValueOnce(throwError(() => new Error('offline')));
    await page.add(product('desk'));
    expect(page.message()).toBe('arSpace.productError');
    expect(page.items()).toEqual([]);
    await page.add(product('desk'));
    expect(page.message()).toBeNull();
    expect(page.items()).toHaveLength(1);
  });

  it('cancels an outstanding detail request when leaving the room', async () => {
    const detail = new Subject();
    getProductById.mockReturnValueOnce(detail);
    const loading = page.add(product('desk'));
    await page.add(product('chair'));
    expect(getProductById).toHaveBeenCalledTimes(1);
    fixture.destroy();
    await loading;
    expect(detail.observed).toBe(false);
    expect(page.items()).toEqual([]);
  });
});
