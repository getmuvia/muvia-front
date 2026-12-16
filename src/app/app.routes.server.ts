import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: 'quotations/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'stores/:id',
    renderMode: RenderMode.Client
  },
  {
    path: 'seller/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'products/:id',
    renderMode: RenderMode.Client
  },
  {
    path: 'ar-space',
    renderMode: RenderMode.Client
  },
  {
    path: 'virtual-room',
    renderMode: RenderMode.Client
  },
  {
    path: 'virtual-staging/**',
    renderMode: RenderMode.Client
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
