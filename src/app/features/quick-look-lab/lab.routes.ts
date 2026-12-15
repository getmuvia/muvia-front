import type { Routes } from '@angular/router';
import { pageMetadata } from '@core/services/i18n/route-metadata';
import { QuickLookLab } from './quick-look-lab';
import { appClipTrial, usdTrials } from './trials';

export const LAB_ROUTES: Routes = [
  ...usdTrials.map(trial => ({
    path: trial.path,
    component: QuickLookLab,
    data: { trial, headerStyle: 'solid', metadata: pageMetadata(trial.title, trial.hint) },
  })),
  {
    path: appClipTrial.path,
    loadComponent: () => import('@features/ar-app-clip/ar-app-clip').then(m => m.ArAppClip),
    data: {
      trial: appClipTrial,
      headerStyle: 'solid',
      metadata: pageMetadata(appClipTrial.title, appClipTrial.hint),
    },
  },
];
