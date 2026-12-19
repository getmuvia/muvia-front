import { Routes } from '@angular/router';
import { authGuard, vendorGuard } from '@core/auth/guards/auth.guard';
import { pageMetadata } from '@core/services/i18n/route-metadata';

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
                data: { headerStyle: 'solid', metadata: pageMetadata('catalog.products', 'app.metadata.catalog') }
            },
            {
                path: 'products/measure',
                loadComponent: () => import('./features/shop/product/product-measure/product-measure').then(m => m.ProductMeasure),
                data: { metadata: pageMetadata('catalog.searchByDimensions', 'catalog.enterTheAvailableSpaceAndFilterTheCatalogFor') }
            },
            {
                path: 'products/:id',
                loadComponent: () => import('./features/shop/product/product-detail/product-detail').then(m => m.ProductDetail),
                data: {
                    headerStyle: 'product-detail',
                    metadata: { ...pageMetadata('app.metadata.product', 'app.metadata.productDescription'), product: true },
                },
            },
            {
                path: 'stores/:id',
                loadComponent: () => import('./features/shop/store/store-profile').then(m => m.StoreProfile),
                data: { headerStyle: 'solid', metadata: pageMetadata('app.metadata.store', 'app.metadata.storeDescription') }
            },
            {
                path: 'location',
                loadComponent: () => import('./features/shop/location/location').then(m => m.Location),
                data: { metadata: pageMetadata('catalog.selectYourLocation', 'catalog.youWillSeeProductsAvailableInTheSelectedCountry') }
            },
            {
                path: 'quotations',
                canActivate: [authGuard],
                loadComponent: () => import('./features/quotations/quotation-list/quotation-list').then(m => m.QuotationList),
                data: {
                    view: 'sent', headerStyle: 'solid', requiresSession: true,
                    metadata: pageMetadata('app.metadata.quotations', 'app.metadata.quotationsDescription'),
                }
            },
            {
                path: 'quotations/:id',
                canActivate: [authGuard],
                data: {
                    requiresSession: true,
                    metadata: pageMetadata('app.metadata.quotation', 'app.metadata.quotationsDescription'),
                },
                loadComponent: () => import('./features/quotations/quotation-detail/quotation-detail').then(m => m.QuotationDetail),
            },
            {
                path: 'auth',
                loadChildren: () => import('./features/auth/auth.routes').then(m => m.AUTH_ROUTES)
            },
            {
                path: 'ar-space',
                loadComponent: () => import('./features/ar-space/ar-space').then(m => m.ArSpace),
                data: {
                    headerStyle: 'solid',
                    metadata: pageMetadata('arSpace.title', 'arSpace.description'),
                },
            },
            {
                path: 'virtual-room',
                loadComponent: () => import('./features/virtual-room/virtual-room').then(m => m.VirtualRoom),
                data: {
                    headerStyle: 'solid',
                    metadata: pageMetadata('virtualRoom.title', 'virtualRoom.description'),
                },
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
        canActivateChild: [vendorGuard],
        data: { requiresSession: true },
        children: [
            {
                path: 'quotations',
                loadComponent: () => import('./features/quotations/quotation-list/quotation-list').then(m => m.QuotationList),
                data: { view: 'received', metadata: pageMetadata('app.metadata.quotations', 'app.metadata.sellerQuotations') }
            },
            {
                path: 'quotations/:id',
                loadComponent: () => import('./features/quotations/quotation-detail/quotation-detail').then(m => m.QuotationDetail),
                data: { view: 'received', metadata: pageMetadata('app.metadata.quotation', 'app.metadata.sellerQuotations') }
            },
            {
                path: 'profile',
                loadComponent: () => import('./features/seller/seller-profile/seller-profile').then(m => m.SellerProfile),
                data: { metadata: pageMetadata('app.metadata.sellerProfile', 'app.metadata.sellerProfileDescription') }
            },
            {
                path: 'products/create',
                loadComponent: () => import('./features/seller/product-create/product-create').then(m => m.ProductCreate),
                data: { metadata: pageMetadata('app.metadata.publishProduct', 'app.metadata.sellerProductDescription') }
            },
            {
                path: 'products/:id/edit',
                loadComponent: () => import('./features/seller/product-create/product-create').then(m => m.ProductCreate),
                data: { metadata: pageMetadata('app.metadata.editProduct', 'app.metadata.sellerProductDescription') }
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
