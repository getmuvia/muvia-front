import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap } from 'rxjs';
import { productInquiry } from '@core/models/product/product-inquiry';
import { I18nService } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import { UserService } from '@core/services/user/user';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { roomBudget } from '../models/room-budget';
import type { PlacedFurniture } from '../models/room-furniture';
import { RoomCatalogModels } from '../services/room-catalog-models';
import { FurnitureEditor } from '../services/furniture-editor';

@Component({
  selector: 'app-room-store',
  imports: [TranslatePipe],
  template: `<a class="font-semibold underline underline-offset-4" [href]="'/stores/' + id()" target="_blank" rel="noopener">
    {{ name() || ('seller.viewStore' | translate) }} ↗
  </a>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class RoomStore {
  readonly id = input.required<string>();
  private readonly users = inject(UserService);
  protected readonly name = toSignal(toObservable(this.id).pipe(
    switchMap(id => this.users.getPublicVendorProfile(id).pipe(
      map(profile => profile.vendorProfile?.businessName), catchError(() => of(null)),
    )),
  ));
}

@Component({
  selector: 'app-room-budget',
  imports: [ProductPrice, TranslatePipe, RoomStore],
  templateUrl: './room-budget.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomBudget {
  readonly items = input.required<readonly PlacedFurniture[]>();
  protected readonly i18n = inject(I18nService);
  protected readonly currency = computed(() => this.market.selectedMarket().currencyCode);
  protected readonly limit = inject(FurnitureEditor).budget;
  protected readonly inquiry = productInquiry;

  protected updateLimit(input: HTMLInputElement): void {
    if (!input.reportValidity()) {
      input.value = this.limit()?.toString() ?? '';
      return;
    }
    this.limit.set(input.value ? input.valueAsNumber : null);
  }
  private readonly market = inject(MarketService);
  private readonly catalog = inject(RoomCatalogModels);
  protected readonly summary = computed(() => roomBudget(this.items(), id => this.catalog.sellerId(id)));
}
