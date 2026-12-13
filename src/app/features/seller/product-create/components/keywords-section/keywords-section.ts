import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, input, model, output } from '@angular/core';

@Component({
    selector: 'app-keywords-section',
    imports: [TranslatePipe],
    templateUrl: './keywords-section.html',
    styleUrl: './keywords-section.css',
})
export class KeywordsSection {
    readonly keywords = input<string[]>([]);
    readonly hasError = input(false);
    readonly keywordsChange = output<string[]>();
    readonly keywordConfirmed = output<void>();
    readonly pendingKeyword = model('');

    onKeydown(event: KeyboardEvent): void {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            this.keywordConfirmed.emit();
        }
    }

    removeKeyword(keyword: string): void {
        this.keywordsChange.emit(this.keywords().filter(k => k !== keyword));
    }

    onInputChange(event: Event): void {
        this.pendingKeyword.set((event.target as HTMLInputElement).value);
    }
}
