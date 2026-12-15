import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import type { ProductSummary } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { demoModels } from './demo-models';
import { QuickLookLab } from './quick-look-lab';
import { trials } from './trials';

function product(id: string): ProductSummary {
  return { id, title: id, category: null, price: 100, currencyCode: 'BOB', primaryImage: null };
}

describe('QuickLookLab', () => {
  const searchProducts = vi.fn();
  const getProductById = vi.fn();
  const revoke = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:preview');
      static override revokeObjectURL = revoke;
    });
    searchProducts.mockReturnValue(of({ data: [], page: 1, totalPages: 1 }));
    getProductById.mockImplementation((id: string) => of({
      assets: [{ type: 'model_3d', metadata: { format: 'usdz' }, url: `https://example.test/${id}.usdz` }],
    }));
    TestBed.configureTestingModule({
      imports: [QuickLookLab],
      providers: [
        { provide: ProductService, useValue: { searchProducts, getProductById } },
        { provide: MarketService, useValue: { selectedMarket: signal({ code: 'BO' }) } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  async function render(index: number) {
    const fixture = TestBed.createComponent(QuickLookLab);
    fixture.componentRef.setInput('trial', trials[index]);
    await fixture.whenStable();
    return fixture;
  }

  it('opens the demo without querying products and releases the link on exit', async () => {
    const fixture = await render(0);
    const page = fixture.componentInstance;
    expect(searchProducts).not.toHaveBeenCalled();
    expect(page.scene.value()?.type).toBe('model/vnd.usdz+zip');
    page.quickLook.set(true);
    fixture.detectChanges();
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('a[rel="ar"]');
    expect(link.href).toBe('blob:preview');
    expect(link.download).toBe('muvia-library.usdz');
    expect(link.querySelector('img:only-child')).not.toBeNull();
    fixture.destroy();
    expect(revoke).toHaveBeenCalledWith('blob:preview');
  });

  it('only builds complete pairs and clears a stale link when a model is removed', async () => {
    const fixture = await render(1);
    const page = fixture.componentInstance;
    const [model] = demoModels();
    const fetchModel = vi.fn(async () => ({ ok: true, arrayBuffer: async () => model.buffer }));
    vi.stubGlobal('fetch', fetchModel);
    page.setCatalog(true);
    await page.add(product('desk'));
    await fixture.whenStable();
    expect(page.href()).toBeNull();
    expect(fetchModel).not.toHaveBeenCalled();
    await page.add(product('desk'));
    await page.add(product('chair'));
    await page.add(product('extra'));
    await fixture.whenStable();
    expect(getProductById).toHaveBeenCalledTimes(2);
    expect(fetchModel).toHaveBeenCalledTimes(2);
    expect(page.href()).toBe('blob:preview');
    page.remove('chair');
    await fixture.whenStable();
    expect(page.href()).toBeNull();
  });

  it('rejects missing USDZ models and recovers from invalid downloads with the demo', async () => {
    const fixture = await render(2);
    const page = fixture.componentInstance;
    page.setCatalog(true);
    getProductById.mockReturnValueOnce(of({ assets: [] }));
    await page.add(product('lamp'));
    expect(page.message()).toBe('arLab.missing');
    expect(page.models.items()).toHaveLength(0);
    vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(64) }));
    await page.add(product('desk'));
    await page.add(product('chair'));
    await fixture.whenStable();
    expect(page.pair.error()).toBeTruthy();
    expect(page.href()).toBeNull();
    page.setCatalog(false);
    await fixture.whenStable();
    expect(page.href()).toBe('blob:preview');
  });

  it('rebuilds the layout on a committed edit without fetching the same pair again', async () => {
    const fixture = await render(5);
    const page = fixture.componentInstance;
    const [model] = demoModels();
    const fetchModel = vi.fn(async () => ({ ok: true, arrayBuffer: async () => model.buffer }));
    vi.stubGlobal('fetch', fetchModel);
    page.setCatalog(true);
    await page.add(product('desk'));
    await page.add(product('chair'));
    await fixture.whenStable();
    const previous = page.scene.value();
    const [a, b] = page.layout();
    expect(a.x).toBe(-0.8);
    page.layout.set([{ ...a, x: 0.3, yaw: 45 }, b]);
    await fixture.whenStable();
    expect(page.scene.value()).not.toBe(previous);
    expect(page.scene.value()?.type).toBe('model/vnd.usdz+zip');
    expect(page.layout()[1]).toBe(b);
    expect(fetchModel).toHaveBeenCalledTimes(2);
    page.remove('desk');
    await page.add(product('bench'));
    await fixture.whenStable();
    expect(page.layout()[0]).toEqual(a);
    page.setCatalog(false);
    await fixture.whenStable();
    expect(page.layout()[0]).toEqual({ x: -0.5, z: 0, yaw: 0 });
  });
});
