import type { TranslationKey } from '@core/services/i18n/i18n';
import { Component, input } from '@angular/core';
import { ProductSummary } from '@core/models/product/product-summary';
import { ProductCard } from '@shared/components/product-card/product-card';

import { Skeleton } from '@shared/components/loaders/skeleton/skeleton';
import { EmptyState } from '@shared/components/empty-state/empty-state';

@Component({
    selector: 'app-product-grid',
    imports: [ProductCard, Skeleton, EmptyState],
    templateUrl: './product-grid.html',
    styleUrl: './product-grid.css',
})
export class ProductGrid {
    readonly products = input<ProductSummary[]>([]);
    readonly isLoading = input<boolean>(false);
    readonly emptyTitle = input<TranslationKey>('common.noProducts');
    readonly emptyDescription = input<TranslationKey>('common.weFoundNoProductsMatchingYourSearchTryOther');
}
