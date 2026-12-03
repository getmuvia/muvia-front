import { Routes } from '@angular/router';
import { authGuard, vendorGuard } from '@core/auth/guards/auth.guard';

export const routes: Routes = [
    {
        path: '',
        loadComponent: () => import('./layout/shop-layout/shop-layout').then(m => m.ShopLayout),
        children: [
            {
                path: 'home',
                loadComponent: () => import('./features/shop/home/home').then(m => m.Home),
                data: { headerStyle: 'transparent' }
            },
            {
                path: 'products',
                loadComponent: () => import('./features/shop/product/product-list/product-list').then(m => m.ProductList),
                data: { headerStyle: 'solid' }
            },
            {
                path: 'products/measure',
                loadComponent: () => import('./features/shop/product/product-measure/product-measure').then(m => m.ProductMeasure),
            },
            {
                path: 'products/:id',
                loadComponent: () => import('./features/shop/product/product-detail/product-detail').then(m => m.ProductDetail),
                data: { headerStyle: 'product-detail' },
            },
            {
                path: 'stores/:id',
                loadComponent: () => import('./features/shop/store/store-profile').then(m => m.StoreProfile),
                data: { headerStyle: 'solid' }
            },
            {
                path: 'location',
                loadComponent: () => import('./features/shop/location/location').then(m => m.Location),
            },
            {
                path: 'quotations',
                canActivate: [authGuard],
                loadComponent: () => import('./features/quotations/quotation-list/quotation-list').then(m => m.QuotationList),
                data: { view: 'sent', headerStyle: 'solid', requiresSession: true }
            },
            {
                path: 'quotations/:id',
                canActivate: [authGuard],
                data: { requiresSession: true },
                loadComponent: () => import('./features/quotations/quotation-detail/quotation-detail').then(m => m.QuotationDetail),
            },
            {
                path: 'auth',
                loadChildren: () => import('./features/auth/auth.routes').then(m => m.AUTH_ROUTES)
            },
            {
                path: 'virtual-staging',
                canActivate: [authGuard],
                data: { requiresSession: true },
                loadChildren: () => import('./features/virtual-staging/virtual-staging.routes').then(m => m.VIRTUAL_STAGING_ROUTES)
            },
            {
                path: '',
                redirectTo: 'home',
                pathMatch: 'full'
            }
        ]
    },
    {
        path: 'seller',
        loadComponent: () => import('./layout/seller-layout/seller-layout').then(m => m.SellerLayout),
        canActivate: [authGuard, vendorGuard],
        data: { requiresSession: true },
        children: [
            {
                path: 'quotations',
                loadComponent: () => import('./features/quotations/quotation-list/quotation-list').then(m => m.QuotationList),
                data: { view: 'received' }
            },
            {
                path: 'quotations/:id',
                loadComponent: () => import('./features/quotations/quotation-detail/quotation-detail').then(m => m.QuotationDetail),
                data: { view: 'received' }
            },
            {
                path: 'profile',
                loadComponent: () => import('./features/seller/seller-profile/seller-profile').then(m => m.SellerProfile),
            },
            {
                path: 'products/create',
                loadComponent: () => import('./features/seller/product-create/product-create').then(m => m.ProductCreate),
            },
            {
                path: 'products/:id/edit',
                loadComponent: () => import('./features/seller/product-create/product-create').then(m => m.ProductCreate),
            },
            {
                path: '',
                redirectTo: 'profile',
                pathMatch: 'full'
            }
        ]
    },
    {
        path: '**',
        redirectTo: 'home'
    }
];
