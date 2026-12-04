import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { Component, computed, input, output } from '@angular/core';
import { EditTriggerButton } from '@shared/components/buttons/edit-trigger-button/edit-trigger-button';
import { BusinessHours, SocialLink } from '@core/models/user/vendor-profile';

@Component({
    selector: 'app-store-sidebar',
    imports: [TranslatePipe, EditTriggerButton],
    templateUrl: './store-sidebar.html',
})
export class StoreSidebar {
    readonly aboutText = input('');
    readonly businessHours = input<BusinessHours>({});
    readonly socialLinks = input<SocialLink[]>([]);
    readonly editable = input(false);
    readonly hasBusinessHours = computed(() => Object.keys(this.businessHours()).length > 0);

    readonly editInfo = output<HTMLButtonElement>();

    readonly weekDays = [
        { key: 'monday', label: 'common.monday' },
        { key: 'tuesday', label: 'common.tuesday' },
        { key: 'wednesday', label: 'common.wednesday' },
        { key: 'thursday', label: 'common.thursday' },
        { key: 'friday', label: 'common.friday' },
        { key: 'saturday', label: 'common.saturday' },
        { key: 'sunday', label: 'common.sunday' }
    ] as const;
}
