import { Routes } from '@angular/router';
import { guestGuard } from '@core/auth/guards/auth.guard';
import { pageMetadata } from '@core/services/i18n/route-metadata';

export const AUTH_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () => import('./layouts/auth-layout').then(m => m.AuthLayout),
        canActivate: [guestGuard],
        children: [
            {
                path: 'login',
                loadComponent: () => import('./login/login').then(m => m.Login),
                data: { headerStyle: 'overlay', metadata: pageMetadata('app.metadata.signIn', 'app.metadata.signInDescription') }
            },
            {
                path: 'register',
                redirectTo: 'login',
                pathMatch: 'full'
            },
            {
                path: '',
                redirectTo: 'login',
                pathMatch: 'full'
            }
        ]
    }
];
