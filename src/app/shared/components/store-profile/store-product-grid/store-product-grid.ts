import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, input } from '@angular/core';
import type { ProductPreview } from '@core/models/product/product-summary';
import { ProductCard } from '@shared/components/product-card/product-card';

@Component({
    selector: 'app-store-product-grid',
    imports: [TranslatePipe, ProductCard],
    templateUrl: './store-product-grid.html',
    styleUrl: './store-product-grid.css',
})
export class StoreProductGrid {
    readonly products = input<ProductPreview[]>([]);
    readonly editable = input(false);
    readonly showCategory = input(false);
    readonly prioritizeFirst = input(true);
}
