import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CategoryService } from '@core/services/category/category';
import { I18nService } from '@core/services/i18n/i18n';
import { of } from 'rxjs';
import { ProductMeasure } from './product-measure';

describe('ProductMeasure translations', () => {
  afterEach(() => localStorage.removeItem('muvia.language'));

  it.each([
    ['es', 'Medida máxima (cm)', 'Ancho máximo: 80 cm'],
    ['en', 'Maximum dimension (cm)', 'Maximum Width: 80 cm'],
  ] as const)('renders a fixed label and an interpolated summary in %s', (language, label, summary) => {
    TestBed.configureTestingModule({
      imports: [ProductMeasure],
      providers: [
        provideRouter([]),
        { provide: CategoryService, useValue: { getCategories: () => of([]) } },
      ],
    });
    TestBed.inject(I18nService).selectLanguage(language);
    const fixture = TestBed.createComponent(ProductMeasure);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('label[for="measurement-value"]')?.textContent?.trim()).toBe(label);

    const measurement = page.querySelector<HTMLInputElement>('#measurement-value')!;
    measurement.value = '80';
    measurement.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(page.textContent).toContain(summary);
  });
});
