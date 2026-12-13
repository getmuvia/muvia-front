import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ProductAvailabilityMode } from '@core/models/product/product-availability';
import { ProductCondition } from '@core/models/product/product-condition';
import { vendorProfileFixture } from '@core/models/user/testing/vendor-profile-fixture';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { UserService } from '@core/services/user/user';
import { productFixture } from '../../testing/product-fixture';
import { ProductOverview } from './product-overview';

describe('ProductOverview', () => {
  const selectedMarket = signal({ code: 'BO' });
  const locale = signal('es-BO');
  let fixture: ComponentFixture<ProductOverview>;
  let page: HTMLElement;

  beforeEach(() => {
    localStorage.removeItem('muvia.language');
    selectedMarket.set({ code: 'BO' });
    locale.set('es-BO');
    TestBed.configureTestingModule({
      imports: [ProductOverview],
      providers: [
        { provide: MarketService, useValue: { selectedMarket, locale } },
        {
          provide: UserService,
          useValue: { getPublicVendorProfile: () => of({ vendorProfile: vendorProfileFixture() }) },
        },
      ],
    });
    fixture = TestBed.createComponent(ProductOverview);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('product', productFixture());
    fixture.detectChanges();
  });

  afterEach(() => localStorage.removeItem('muvia.language'));

  it('starts with three closed disclosures and expands each from its own summary', () => {
    const disclosures = Array.from(page.querySelectorAll('details'));
    const titles = disclosures.map((details) =>
      details.querySelector('summary')?.firstChild?.textContent?.trim(),
    );
    expect(titles).toEqual(['Descripción', 'Medidas y materiales', 'Entrega y coordinación']);
    expect(disclosures.every((details) => !details.open)).toBe(true);

    for (const details of disclosures) {
      details.querySelector('summary')!.click();
      expect(details.open).toBe(true);
      details.querySelector('summary')!.click();
      expect(details.open).toBe(false);
    }
    expect(disclosures[0].textContent).toContain('Descripción original del vendedor.');
    expect(disclosures[1].textContent).toContain('Roble macizo');
    expect(disclosures[2].textContent).toContain('catálogo de demostración');
  });

  it('updates the price, currency and stock from the same market listing', () => {
    const price = page.querySelector('app-product-price')!;
    expect(price.textContent).toContain('Bs');
    expect(price.textContent).toMatch(/2\D?450,00/);
    expect(page.textContent).toContain('2 unidades');
    selectedMarket.set({ code: 'PE' });
    locale.set('es-PE');
    fixture.detectChanges();
    expect(price.textContent).toContain('S/');
    expect(price.textContent).toContain('180.50');
    expect(page.querySelector('header')?.textContent).toContain('Sin stock');
    expect(page.textContent).toContain('0 unidades');
    expect(page.textContent).not.toContain('Por pedido');
  });

  it('retains a known foreign currency when the current market has no listing', () => {
    const product = productFixture();
    fixture.componentRef.setInput('product', { ...product, listings: [product.listings![1]] });
    fixture.detectChanges();
    const price = page.querySelector('app-product-price')!.textContent;
    expect(price).toContain('PEN');
    expect(price).toContain('180,50');
    expect(price).not.toContain('Bs');
  });

  it('localizes condition badges and interface copy while preserving the seller content', async () => {
    fixture.componentRef.setInput(
      'product',
      productFixture({ condition: ProductCondition.USED, title: 'Guardar' }),
    );
    fixture.detectChanges();
    const condition = page.querySelector('header [data-product-condition]')!;
    expect(condition.textContent).toContain('Usado');
    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(condition.textContent).toContain('Used');
    expect(page.querySelector('h1')?.textContent).toBe('Guardar');
    expect(page.textContent).toContain('Descripción original del vendedor.');
    expect(page.textContent).toContain('Roble macizo');
  });

  it('shows localized published measurements on their own axes and handles missing specifications', () => {
    fixture.componentRef.setInput('product', productFixture({
      specifications: { dimensions: { width: 1.4, depth: 0.6, height: 0.075, unit: 'm' } },
    }));
    fixture.detectChanges();
    const dimensions = page.querySelector('app-published-dimensions')!;
    expect(Array.from(dimensions.querySelectorAll('dd'), (dd) => dd.textContent.trim())).toEqual([
      '140 cm', '60 cm', '7,5 cm',
    ]);
    locale.set('en-US');
    fixture.detectChanges();
    expect(Array.from(dimensions.querySelectorAll('dd'), (dd) => dd.textContent.trim())).toEqual([
      '140 cm', '60 cm', '7.5 cm',
    ]);
    fixture.componentRef.setInput(
      'product',
      productFixture({ specifications: null, description: '' }),
    );
    fixture.detectChanges();
    expect(page.querySelector('app-published-dimensions')).toBeNull();
    expect(page.textContent).toContain('Medidas no especificadas');
    expect(page.textContent).toContain('todavía no ha añadido una descripción');
    expect(page.textContent).not.toContain('A cotizar');
  });

  it('keeps stock badges separate from made-to-order production and shipping information', () => {
    fixture.componentRef.setInput('product', productFixture({
      availabilityMode: ProductAvailabilityMode.MADE_TO_ORDER,
      leadTimeMinDays: 10,
      leadTimeMaxDays: 15,
      acceptsCustomDimensions: true,
    }));
    fixture.componentRef.setInput('canCustomize', true);
    fixture.detectChanges();
    const header = page.querySelector('header')!;
    expect(header.textContent).toContain('Por pedido');
    expect(header.textContent).toContain('Medidas personalizables');
    expect(header.textContent).not.toContain('En stock');
    expect(header.textContent).not.toContain('10–15 días');
    const delivery = page.querySelectorAll('details')[2];
    expect(delivery.textContent).toContain('10–15 días');
    expect(delivery.textContent).toContain('El plazo de fabricación excluye el envío');
    expect(delivery.textContent).not.toContain('unidades');
  });

  it('shares the current product from the summary', () => {
    const share = vi.fn();
    fixture.componentInstance.share.subscribe(share);
    page.querySelector('header button')!.dispatchEvent(new MouseEvent('click'));
    expect(share).toHaveBeenCalledOnce();
  });

  it('offers a custom quote directly below the inquiry link only when available', async () => {
    const customize = vi.fn();
    fixture.componentInstance.customize.subscribe(customize);
    const selector = '[aria-controls="dimension-studio"]';
    const inquiry = page.querySelector<HTMLAnchorElement>('aside a[href^="mailto:"]')!;
    expect(inquiry.textContent).toContain('Solicitar información');
    expect(page.querySelector(selector)).toBeNull();
    fixture.componentRef.setInput('canCustomize', true);
    fixture.detectChanges();
    expect(page.querySelectorAll(selector)).toHaveLength(1);
    const button = page.querySelector<HTMLButtonElement>(selector)!;
    expect(inquiry.nextElementSibling).toBe(button);
    expect(button.textContent).toContain('Cotizar a medida');
    expect(page.querySelector('aside')?.textContent).toContain(
      'El comercio cotiza el precio final para tus medidas.',
    );
    button.click();
    expect(customize).toHaveBeenCalledOnce();

    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(inquiry.textContent).toContain('Request information');
    expect(button.textContent).toContain('Get a custom quote');
  });

  it('omits the contact panel when an older product has no store identifier', () => {
    fixture.componentRef.setInput('product', productFixture({ sellerId: '' }));
    fixture.detectChanges();
    expect(page.querySelector('aside')).toBeNull();
    expect(page.querySelectorAll('details')).toHaveLength(3);
  });
});
