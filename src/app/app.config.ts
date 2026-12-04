import { ApplicationConfig, ErrorHandler, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from './app.routes';
import { provideClientHydration } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { authInterceptor } from '@core/auth/interceptors/auth.interceptor';
import { errorInterceptor } from '@core/interceptors/error.interceptor';
import { correlationInterceptor } from '@core/interceptors/correlation.interceptor';
import { GlobalErrorHandler } from '@core/observability/global-error-handler';
import { RouteMetadata } from '@core/services/i18n/route-metadata';
import { appInit } from './app-init';

// Correlation needs the Authorization header on authenticated GET requests.
export const appHttpProviders = provideHttpClient(withInterceptors([
  authInterceptor,
  correlationInterceptor,
  errorInterceptor,
]));

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' })
    ),
    provideClientHydration(),
    { provide: TitleStrategy, useExisting: RouteMetadata },
    appHttpProviders,
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideAppInitializer(appInit)
  ]
};
