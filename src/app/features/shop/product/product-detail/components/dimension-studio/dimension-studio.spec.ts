import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/services/auth';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import type { User } from '@core/auth/models/auth.models';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { productFixture } from '../../testing/product-fixture';
import { QUOTATION_FIXTURE_ID, quotationFixture } from '@core/models/quotation/testing/quotation-fixture';
import { DimensionStudio } from './dimension-studio';

describe('Custom-dimension quotation journey', () => {
  const user = signal<User | null>({
    id: 'customer',
    email: 'customer@example.test',
    role: 'consumer',
  });
  let http: HttpTestingController;
  beforeEach(() => {
    user.set({ id: 'customer', email: 'customer@example.test', role: 'consumer' });
    localStorage.removeItem('muvia.language');
    TestBed.configureTestingModule({
      imports: [DimensionStudio],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        { provide: AuthService, useValue: { currentUser: user } },
        {
          provide: MarketService,
          useValue: { selectedMarket: signal({ code: 'BO' }), locale: signal('es-BO') },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => http.verify());
  function setup() {
    const fixture = TestBed.createComponent(DimensionStudio);
    // The studio's host id replaces the root id that TestBed uses for DOM cleanup.
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.onDestroy(() => host.remove());
    const product = productFixture({ acceptsCustomDimensions: true });
    fixture.componentRef.setInput('product', product);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, product };
  }

  it('localizes the notes example without suggesting desk features for other furniture', async () => {
    const { fixture, product } = setup();
    const page: HTMLElement = fixture.nativeElement;
    const notes = page.querySelector<HTMLTextAreaElement>('#studio-notes')!;
    expect(notes.placeholder).toContain('pasacables');
    fixture.componentRef.setInput('product', {
      ...product,
      category: { ...product.category, code: 'TABLE' },
    });
    fixture.detectChanges();
    expect(notes.placeholder).toContain('materiales');
    expect(notes.placeholder).not.toContain('escritorio');
    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(notes.placeholder).toContain('materials');
    expect(notes.value).toBe('');
  });

  it('compares requested dimensions without changing the catalog measurements or reference price', async () => {
    const { fixture, component, product } = setup();
    expect(fixture.nativeElement.querySelector('#studio-notes')).not.toBeNull();
    component.draft.update((draft) => ({ ...draft, width: 160, notes: 'Más ancho' }));
    fixture.detectChanges();
    expect(component.comparisonDimensions().width).toBe(160);
    expect(product.specifications?.dimensions?.width).toBe(140);
    expect(component.referencePrice().amount).toBe(2450);
    await component.review(new Event('submit'));
    fixture.detectChanges();
    expect(component.reviewOpen()).toBe(true);
    expect(document.activeElement?.id).toBe('dimension-studio-title');
    expect(fixture.nativeElement.textContent).toContain('A cotizar');
    expect(fixture.nativeElement.textContent).toContain(user()!.email);
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    const page: HTMLElement = fixture.nativeElement;
    const widthRow = page.querySelector('app-dimension-comparison tbody tr');
    expect(widthRow?.querySelector('th')?.textContent?.trim()).toBe('Ancho');
    expect(Array.from(widthRow?.querySelectorAll('td') ?? [], (cell) => cell.textContent?.trim()))
      .toEqual(['140 cm', '160 cm']);
  });

  it('requires a changed measurement even when the customer adds notes or submits directly', async () => {
    const { fixture, component } = setup();
    const page: HTMLElement = fixture.nativeElement;
    const review = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(review.disabled).toBe(true);
    component.draft.update((draft) => ({ ...draft, notes: 'Consulta' }));
    fixture.detectChanges();
    expect(review.disabled).toBe(true);
    await component.review(new Event('submit'));
    expect(component.reviewOpen()).toBe(false);

    component.draft.update((draft) => ({ ...draft, height: 75.1 }));
    fixture.detectChanges();
    expect(review.disabled).toBe(false);
    component.draft.update((draft) => ({ ...draft, height: 75 }));
    fixture.detectChanges();
    expect(review.disabled).toBe(true);

    component.draft.update((draft) => ({ ...draft, depth: 61 }));
    fixture.detectChanges();
    expect(review.disabled).toBe(false);
    const requestedDepth = page.querySelector('app-dimension-comparison tbody tr:nth-child(2) td:last-child');
    expect(requestedDepth?.textContent?.trim()).toBe('61 cm');
    const reset = page.querySelector<HTMLButtonElement>('fieldset button')!;
    reset.click();
    fixture.detectChanges();
    expect(requestedDepth?.textContent?.trim()).toBe('60 cm');
    expect(review.disabled).toBe(true);
    expect(component.draft().notes).toBe('Consulta');
  });

  it('prevents sending if the draft matches the published dimensions again after review', async () => {
    const { component } = setup();
    component.draft.update((draft) => ({ ...draft, width: 141 }));
    await component.review(new Event('submit'));
    expect(component.reviewOpen()).toBe(true);
    component.reset();
    await component.send();
    http.expectNone(API_ENDPOINTS.QUOTATIONS.BASE);
  });

  it('accepts millimetre increments in centimetres and rejects finer measurements without rounding', async () => {
    const { fixture, component } = setup();
    const page: HTMLElement = fixture.nativeElement;
    const width = page.querySelector<HTMLInputElement>('#studio-width')!;
    const review = page.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(width.step).toBe('0.1');
    expect(width.hasAttribute('aria-describedby')).toBe(false);
    width.value = '140.008';
    width.dispatchEvent(new Event('input'));
    width.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(component.fields.width().invalid()).toBe(true);
    expect(width.getAttribute('aria-describedby')).toBe('studio-error-width');
    expect(page.querySelector('#studio-error-width')?.textContent).toContain(
      'Usa como máximo un decimal.',
    );
    expect(review.disabled).toBe(true);
    await component.review(new Event('submit'));
    expect(component.reviewOpen()).toBe(false);

    width.value = '140.1';
    width.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(review.disabled).toBe(false);
    expect(width.hasAttribute('aria-describedby')).toBe(false);
    await component.review(new Event('submit'));
    expect(component.reviewOpen()).toBe(true);
    expect(component.requested().width).toBe(140.1);
  });

  it.each([
    {
      dimensions: { width: 1.8, depth: 0.6, height: 0.75, unit: 'm' },
      expected: { width: 180, depth: 60, height: 75, unit: 'cm' },
    },
    {
      dimensions: { width: 50, depth: 24, height: 30, unit: 'in' },
      expected: { width: 127, depth: 61, height: 76.2, unit: 'cm' },
    },
    {
      dimensions: { width: 140, depth: 60.25, height: 75, unit: 'cm' },
      expected: { width: 140, depth: 60.3, height: 75, unit: 'cm' },
    },
  ])('converts $dimensions.unit to cm without counting conversion as a change', async ({ dimensions, expected }) => {
    const { fixture, component, product } = setup();
    fixture.componentRef.setInput('product', { ...product, specifications: { dimensions } });
    fixture.detectChanges();
    expect(component.base()).toEqual(expected);
    expect(component.requested()).toEqual(expected);
    expect(component.canContinue()).toBe(false);
    component.draft.update((draft) => ({ ...draft, width: 142.5 }));
    await component.review(new Event('submit'));
    const saving = component.send();
    const request = http.expectOne(API_ENDPOINTS.QUOTATIONS.BASE);
    expect(request.request.body.dimensions).toEqual({ ...expected, width: 142.5 });
    request.flush(quotationFixture());
    await saving;
  });

  it('blocks invalid measurements before opening review or submitting anything', async () => {
    const { component, fixture } = setup();
    component.draft.update((draft) => ({ ...draft, width: 0 }));
    await component.review(new Event('submit'));
    fixture.detectChanges();
    expect(component.reviewOpen()).toBe(false);
    expect(component.fields.width().invalid()).toBe(true);
    expect(document.activeElement?.id).toBe('studio-width');
    component.reset();
    expect(component.draft().width).toBe(140);
    expect(component.fields().invalid()).toBe(false);
  });

  it('preserves a draft and request identifier when retrying a failed submission', async () => {
    const { component } = setup();
    component.draft.update((draft) => ({ ...draft, width: 160, notes: 'Más ancho' }));
    await component.review(new Event('submit'));
    const firstAttempt = component.send();
    const failed = http.expectOne(API_ENDPOINTS.QUOTATIONS.BASE);
    const payload = failed.request.body;
    expect(payload).toMatchObject({
      productId: 'desk',
      marketCode: 'BO',
      dimensions: { width: 160, depth: 60, height: 75, unit: 'cm' },
      notes: 'Más ancho',
    });
    expect(payload.publishedPrice).toBeUndefined();
    expect(payload.customerEmail).toBeUndefined();
    failed.flush({}, { status: 503, statusText: 'Unavailable' });
    await firstAttempt;
    expect(component.error()).toBe('quotations.sendFailed');
    expect(component.draft().width).toBe(160);
    const retry = component.send();
    const saved = http.expectOne(API_ENDPOINTS.QUOTATIONS.BASE);
    expect(saved.request.body.requestId).toBe(payload.requestId);
    saved.flush(quotationFixture());
    await retry;
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/quotations', QUOTATION_FIXTURE_ID], {
      queryParams: { created: '1' },
    });
  });

  it('returns an anonymous customer to the chosen dimensions after login', async () => {
    user.set(null);
    const { component, fixture } = setup();
    expect(fixture.nativeElement.querySelector('textarea')).toBeNull();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    component.draft.update((draft) => ({ ...draft, width: 160 }));
    await component.review(new Event('submit'));
    const navigate = vi.mocked(TestBed.inject(Router).navigate);
    const [, options] = navigate.mock.calls[0];
    expect(options?.queryParams?.['returnUrl']).toContain('width=160');
    expect(options?.queryParams?.['returnUrl']).toContain('quote=1');
    expect(component.reviewOpen()).toBe(false);
  });

  it('allows a vendor to add notes and review a quote for another store', async () => {
    user.set({ id: 'other-store', email: 'other@example.test', role: 'vendor' });
    const { component, fixture } = setup();
    const page: HTMLElement = fixture.nativeElement;
    const notes = page.querySelector<HTMLTextAreaElement>('#studio-notes')!;
    expect(notes.labels?.[0]?.textContent).toBe('Cuéntale al comercio qué necesitas (opcional)');
    expect(page.querySelector('#studio-notes-help')?.textContent?.trim()).toBe('Hasta 2000 caracteres');
    expect(notes.getAttribute('aria-describedby')).toBe('studio-notes-help');
    component.draft.update((draft) => ({ ...draft, width: 150 }));
    notes.value = 'Necesito un escritorio más ancho';
    notes.dispatchEvent(new Event('input'));
    await component.review(new Event('submit'));
    fixture.detectChanges();
    expect(component.reviewOpen()).toBe(true);
    expect(page.textContent).toContain('Necesito un escritorio más ancho');
  });

  it('blocks the store owner from requesting a quote for their own product', async () => {
    user.set({ id: 'seller', email: 'owner@example.test', role: 'vendor' });
    const { component, fixture } = setup();
    expect(fixture.nativeElement.querySelector('button[type="submit"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Este producto pertenece a tu comercio.');
    component.draft.update((draft) => ({ ...draft, width: 150 }));
    await component.review(new Event('submit'));
    expect(component.reviewOpen()).toBe(false);
  });

  it('removes private comments and closes review when the customer signs out', async () => {
    const { component, fixture } = setup();
    component.draft.update((draft) => ({ ...draft, width: 160, notes: 'Consulta privada' }));
    await component.review(new Event('submit'));
    fixture.detectChanges();
    user.set(null);
    fixture.detectChanges();
    expect(component.reviewOpen()).toBe(false);
    expect(component.draft().notes).toBe('');
    expect(component.draft().width).toBe(160);
    expect(fixture.nativeElement.textContent).not.toContain('Consulta privada');
    expect(fixture.nativeElement.textContent).not.toContain('customer@example.test');
  });
});
