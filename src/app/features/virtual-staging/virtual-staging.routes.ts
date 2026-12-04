import { Routes } from '@angular/router';
import { pageMetadata } from '@core/services/i18n/route-metadata';

export const VIRTUAL_STAGING_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () => import('./virtual-staging').then(m => m.VirtualStaging),
        data: { metadata: pageMetadata('staging.designYourSpaceWithAi', 'staging.uploadAPhotoOfYourRoomAndChooseThe') },
    },
    {
        path: 'result',
        loadComponent: () => import('./result/result').then(m => m.Result),
        data: { metadata: pageMetadata('staging.decoratedRoom', 'staging.thisVisualizationWasGeneratedWithTheProductYouSelected') },
    }
];
