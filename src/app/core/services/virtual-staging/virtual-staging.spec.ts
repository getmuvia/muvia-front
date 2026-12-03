import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import type { VirtualStagingResponse } from '@core/models/ai/virtual-staging.models';
import { ProductCondition } from '@core/models/product/product-condition';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { VirtualStagingService } from './virtual-staging';

describe('VirtualStagingService', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = vi.fn(() => 'blob:room-image');
      static override revokeObjectURL = vi.fn();
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: UploadFileService,
          useValue: { uploadPrivateFile: () => of({ key: 'rooms/original.webp' }) },
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.inject(HttpTestingController).verify();
  });

  it('returns the complete API response and exposes only the result view data in state', async () => {
    const response: VirtualStagingResponse = {
      analysis: {
        roomType: 'living room',
        style: 'modern',
        emptyAreas: ['corner'],
        suggestedFurniture: ['chair'],
        colorPalette: [],
      },
      selectedProduct: {
        id: 'chair',
        condition: ProductCondition.NEW,
        title: 'Accent chair',
        description: null,
        price: 120,
        imageUrl: 'https://storage.example.test/chair.webp',
      },
      stagedImageUrl: 'https://storage.example.test/staged.webp',
      stagedImageExpiresAt: '2026-12-02T22:00:00Z',
      quota: { limit: 10, remaining: 9 },
      metadata: { processingTimeMs: 250, productsFound: 1 },
    };
    const service = TestBed.inject(VirtualStagingService);
    const file = new File(['room image'], 'room.webp', { type: 'image/webp' });
    const generation = firstValueFrom(service.generateStagedRoom(file, response.selectedProduct.id));

    TestBed.inject(HttpTestingController)
      .expectOne({ url: API_ENDPOINTS.AI.VIRTUAL_STAGING, method: 'POST' })
      .flush(response);

    await expect(generation).resolves.toEqual(response);
    expect(service.currentResult()).toEqual({
      stagedImageUrl: response.stagedImageUrl,
      selectedProduct: response.selectedProduct,
    });
    expect(service.quota()).toEqual(response.quota);
  });
});
