import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { LanguageSelector } from './language-selector';

@Component({
  imports: [LanguageSelector, TranslatePipe],
  template: `
    <app-language-selector />
    <p>{{ 'common.save' | translate }}</p>
  `,
})
class LanguageSelectorHost {}

describe('LanguageSelector', () => {
  beforeEach(() => localStorage.removeItem('muvia.language'));
  afterEach(() => localStorage.removeItem('muvia.language'));

  it('updates a translated binding and its own label when the user changes language', async () => {
    const fixture = TestBed.createComponent(LanguageSelectorHost);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    const selector = page.querySelector<HTMLSelectElement>('select')!;
    const translatedText = page.querySelector('p');
    expect(selector.getAttribute('aria-label')).toBe('Idioma');
    expect(translatedText?.textContent?.trim()).toBe('Guardar');

    selector.value = 'en';
    selector.dispatchEvent(new Event('change', { bubbles: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(selector.getAttribute('aria-label')).toBe('Language');
    expect(translatedText?.textContent?.trim()).toBe('Save');

    selector.value = 'es';
    selector.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(selector.getAttribute('aria-label')).toBe('Idioma');
    expect(translatedText?.textContent?.trim()).toBe('Guardar');
  });
});
