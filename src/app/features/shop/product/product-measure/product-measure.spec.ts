import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CategoryService } from '@core/services/category/category';
import { I18nService } from '@core/services/i18n/i18n';
import { of } from 'rxjs';
import { ProductMeasure } from './product-measure';

describe('ProductMeasure translations', () => {
  beforeEach(() => localStorage.removeItem('muvia.language'));
  afterEach(() => localStorage.removeItem('muvia.language'));

  it('updates the width limit label and interpolated summary in the same form', async () => {
    TestBed.configureTestingModule({
      imports: [ProductMeasure],
      providers: [
        provideRouter([]),
        { provide: CategoryService, useValue: { getCategories: () => of([]) } },
      ],
    });
    const fixture = TestBed.createComponent(ProductMeasure);
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const measurement = page.querySelector<HTMLInputElement>('#measurement-value')!;
    const label = measurement.labels?.[0];
    expect(label?.textContent?.trim()).toBe('Medida máxima (cm)');
    measurement.value = '80';
    measurement.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(page.textContent).toContain('Ancho máximo: 80 cm');

    await TestBed.inject(I18nService).selectLanguage('en');
    fixture.detectChanges();
    expect(label?.textContent?.trim()).toBe('Maximum dimension (cm)');
    expect(measurement.value).toBe('80');
    expect(page.textContent).toContain('Maximum Width: 80 cm');
    expect(page.textContent).not.toMatch(/\{(?:dimension|value)\}/);
  });
});
