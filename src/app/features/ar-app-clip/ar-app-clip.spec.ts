import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meta } from '@angular/platform-browser';
import { of } from 'rxjs';
import type { ProductSummary } from '@core/models/product/product-summary';
import { MarketService } from '@core/services/market/market';
import { ProductService } from '@core/services/product/product';
import { appClipTrial } from '@features/quick-look-lab/trials';
import { ArAppClip } from './ar-app-clip';
import { buildAppClipInvocationUrl, buildNativeViewerUrl } from './app-clip-url';

function product(id: string, title = id): ProductSummary {
  return { id, title, category: null, price: 150, currencyCode: 'BOB', primaryImage: null };
}

describe('ArAppClip', () => {
  const searchProducts = vi.fn();
  const getProductById = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    searchProducts.mockReturnValue(of({ data: [], page: 1, totalPages: 1 }));
    getProductById.mockImplementation((id: string) => of({
      assets: [{ type: 'model_3d', metadata: { format: 'usdz' }, url: `https://storage.googleapis.com/muvia/${id}.usdz` }],
    }));

    TestBed.configureTestingModule({
      imports: [ArAppClip],
      providers: [
        { provide: ProductService, useValue: { searchProducts, getProductById } },
        { provide: MarketService, useValue: { selectedMarket: signal({ code: 'BO' }) } },
      ],
    });
  });

  async function render() {
    const fixture = TestBed.createComponent(ArAppClip);
    fixture.componentRef.setInput('trial', appClipTrial);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renders a non-sanitized muvia-ar:// link for the 3-piece demo set and manages the Smart App Banner meta tag', async () => {
    const fixture = await render();
    const meta = TestBed.inject(Meta);
    const link = fixture.nativeElement.querySelector('#native-ar-launch') as HTMLAnchorElement;

    expect(link).not.toBeNull();
    const href = link.getAttribute('href') ?? '';
    expect(href.startsWith('muvia-ar://room?')).toBe(true);
    expect(href).toContain('demo=3');
    expect(href.startsWith('unsafe:')).toBe(false);

    const banner = meta.getTag('name="apple-itunes-app"');
    expect(banner?.content).toContain('app-clip-bundle-id=com.muvia.app.Clip');
    expect(banner?.content).toContain('https://app.getmuvia.com/ar-clip?demo=3');

    fixture.destroy();
    expect(meta.getTag('name="apple-itunes-app"')).toBeNull();
  });

  it('supports selecting more than two catalog USDZ models and updates links dynamically', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;

    component.setCatalog(true);
    fixture.detectChanges();
    expect(component.nativeUrl()).toBeNull();
    expect(fixture.nativeElement.querySelector('#native-ar-launch')).toBeNull();

    await component.add(product('table', 'Mesa roble'));
    fixture.detectChanges();
    expect(component.nativeUrl()).toBeNull();

    await component.add(product('chair-1', 'Silla norte'));
    await component.add(product('chair-2', 'Silla sur'));
    await component.add(product('lamp', 'Lámpara pie'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.items()).toHaveLength(4);
    const anchor = fixture.nativeElement.querySelector('#native-ar-launch') as HTMLAnchorElement;
    const href = anchor.getAttribute('href') ?? '';
    expect(href.startsWith('muvia-ar://room?')).toBe(true);

    const parsed = new URL(href.replace(/^muvia-ar:\/\//, 'https://'));
    expect(parsed.searchParams.getAll('u')).toEqual([
      'https://storage.googleapis.com/muvia/table.usdz',
      'https://storage.googleapis.com/muvia/chair-1.usdz',
      'https://storage.googleapis.com/muvia/chair-2.usdz',
      'https://storage.googleapis.com/muvia/lamp.usdz',
    ]);
    expect(parsed.searchParams.getAll('t')).toEqual([
      'Mesa roble',
      'Silla norte',
      'Silla sur',
      'Lámpara pie',
    ]);

    component.remove('lamp');
    component.remove('chair-2');
    component.remove('chair-1');
    fixture.detectChanges();
    expect(component.items()).toHaveLength(1);
    expect(component.nativeUrl()).toBeNull();
  });

  it('reports products missing a USDZ asset without adding them', async () => {
    const fixture = await render();
    const component = fixture.componentInstance;
    component.setCatalog(true);
    getProductById.mockReturnValueOnce(of({ assets: [] }));

    await component.add(product('no-usdz'));
    fixture.detectChanges();

    expect(component.message()).toBe('arLab.missing');
    expect(component.items()).toHaveLength(0);
  });

  it('enforces an HTTPS domain on App Clip invocation URLs even when served over local HTTP LAN', () => {
    const payload = {
      catalog: true,
      items: [
        { id: '1', title: 'A', quickLookUrl: 'https://storage.googleapis.com/a.usdz' },
        { id: '2', title: 'B', quickLookUrl: 'https://storage.googleapis.com/b.usdz' },
        { id: '3', title: 'C', quickLookUrl: 'https://storage.googleapis.com/c.usdz' },
      ],
      returnUrl: 'http://192.168.0.3:4200/ar-lab/app-clip',
    };

    const native = buildNativeViewerUrl(payload);
    expect(native).toContain('returnUrl=http%3A%2F%2F192.168.0.3%3A4200%2Far-lab%2Fapp-clip');

    const httpsClip = buildAppClipInvocationUrl(payload, {
      origin: 'http://192.168.0.3:4200',
      protocol: 'http:',
    });
    expect(httpsClip?.startsWith('https://app.getmuvia.com/ar-clip?')).toBe(true);
  });
});
