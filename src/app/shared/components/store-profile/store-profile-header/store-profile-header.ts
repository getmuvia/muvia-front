import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, input, output } from '@angular/core';
import { EditTriggerButton } from '@shared/components/buttons/edit-trigger-button/edit-trigger-button';
import type { VendorProfile } from '@core/models/user/vendor-profile';
import { VendorRepairBadge } from '@shared/components/vendor-repair-badge/vendor-repair-badge';

@Component({
    selector: 'app-store-profile-header',
    imports: [TranslatePipe, EditTriggerButton, VendorRepairBadge],
    templateUrl: './store-profile-header.html',
})
export class StoreProfileHeader {
    readonly avatarUrl = input<string>('');
    readonly sellerName = input<string>('');
    readonly description = input<string>('');
    readonly isLoading = input(false);
    readonly repairSettings = input<VendorProfile | null>(null);
    readonly editable = input(false);

    readonly editAvatar = output<HTMLButtonElement>();
    readonly editProfile = output<HTMLButtonElement>();
}
