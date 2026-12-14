import { signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import type { VirtualStagingResult } from '@core/models/ai/virtual-staging.models';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { VirtualStagingService } from '@core/services/virtual-staging/virtual-staging';
import { Result } from './result';

describe('Result', () => {
  let currentResult: WritableSignal<VirtualStagingResult | null>;
  let fixture: ComponentFixture<Result>;

  beforeEach(() => {
    localStorage.removeItem('muvia.language');
    currentResult = signal({
      stagedImageUrl: 'https://storage.example.test/staged-image',
      stagedImageExpiresAt: '2026-11-16T11:00:00Z',
      selectedProduct: {
        id: 'chair',
        title: 'Accent chair',
        price: 120,
        currencyCode: 'PEN',
        stock: 0,
        category: null,
        primaryImage: null,
      },
    });
    TestBed.configureTestingModule({
      imports: [Result],
      providers: [
        provideRouter([]),
        {
          provide: MarketService,
          useValue: { selectedMarket: signal({ code: 'BO' }), locale: signal('es-BO') },
        },
        {
          provide: VirtualStagingService,
          useValue: {
            currentResult,
            originalImageUrl: signal('blob:original-room'),
            getActiveResult: () => currentResult(),
          },
        },
      ],
    });

    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(Result);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.removeItem('muvia.language');
  });

  it('renders the selected offer with its own currency and out-of-stock status', () => {
    const page: HTMLElement = fixture.nativeElement;
    const expectedPrice = new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'PEN' }).format(120);
    expect(page.querySelector('app-product-price')?.textContent?.trim()).toBe(expectedPrice);
    expect(page.querySelector('app-product-availability')?.textContent).toContain('Sin stock');
  });

  it('updates the original room image label when the language changes', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const original = page.querySelector('img[src="blob:original-room"]');
    expect(original?.getAttribute('alt')).toBe('Habitación original');

    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(original?.getAttribute('alt')).toBe('Original room');
  });

  it('gives the native slider a localized name and current comparison value', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const slider = page.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider.getAttribute('aria-label')).toBe('Comparación entre la foto original y la escena');
    expect(slider.getAttribute('aria-valuetext')).toBe('50% de la foto original visible');

    slider.value = '70';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(slider.getAttribute('aria-valuetext')).toBe('70% de la foto original visible');

    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(slider.getAttribute('aria-label')).toBe('Original photo and staged scene comparison');
    expect(slider.getAttribute('aria-valuetext')).toBe('70% of the original photo visible');
  });

  it('returns to staging when the active result is cleared', () => {
    currentResult.set(null);
    fixture.detectChanges();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledExactlyOnceWith(
      ['/virtual-staging'], { replaceUrl: true },
    );
  });

  it.each([
    { format: 'PNG', signature: '\x89PNG\r\n\x1a\n', contentType: 'image/png', extension: '.png' },
    { format: 'JPEG', signature: '\xff\xd8\xff', contentType: 'image/jpeg', extension: '.jpg' },
    { format: 'WebP', signature: 'RIFF....WEBP', contentType: 'image/png', extension: '.webp' },
  ])('downloads $format and releases the object URL after the browser can use it', async ({ signature, contentType, extension }) => {
    vi.useFakeTimers();
    const bytes = Uint8Array.from(signature, character => character.charCodeAt(0));
    const image = new Blob([bytes], { type: contentType });
    // jsdom's Blob lacks arrayBuffer(). Keep the byte range requested by the download code.
    vi.spyOn(image, 'slice').mockImplementation((start, end) => {
      const part = bytes.slice(start, end);
      return Object.assign(new Blob([part]), { arrayBuffer: async () => part.buffer });
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => image }));
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:staging-download');
      static override revokeObjectURL = vi.fn();
    });
    let filename = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download;
    });

    await fixture.componentInstance.downloadImage();

    expect(filename).toMatch(/^muvia-staging-\d+\./);
    expect(filename.endsWith(extension)).toBe(true);
    expect(URL.createObjectURL).toHaveBeenCalledExactlyOnceWith(image);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(40_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:staging-download');
  });
});
