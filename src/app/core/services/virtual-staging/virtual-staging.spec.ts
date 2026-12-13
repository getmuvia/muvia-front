import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AuthStateService } from '@core/auth/services/auth-state';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import type { VirtualStagingResponse } from '@core/models/ai/virtual-staging.models';
import { ProductCondition } from '@core/models/product/product-condition';
import type { ProductSummary } from '@core/models/product/product-summary';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { VirtualStagingService } from './virtual-staging';

describe('VirtualStagingService', () => {
  let http: HttpTestingController;
  let service: VirtualStagingService;
  let authState: AuthStateService;
  const room = new File(['room image'], 'room.webp', { type: 'image/webp' });
  const selectedProduct: ProductSummary = {
    id: 'chair',
    title: 'Accent chair',
    price: 120,
    currencyCode: 'PEN',
    stock: 0,
    category: null,
    primaryImage: { url: 'https://storage.example.test/chair.webp', alt: null },
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-16T10:00:00Z'));
    let image = 0;
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = vi.fn(() => `blob:room-image-${++image}`);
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
    http = TestBed.inject(HttpTestingController);
    authState = TestBed.inject(AuthStateService);
    authState.startSession({
      accessToken: 'staging-session',
      user: { id: 'shopper', email: 'shopper@example.test', role: 'consumer' },
    });
    service = TestBed.inject(VirtualStagingService);
  });

  afterEach(() => {
    http.verify();
    authState.endSession();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function responseFor(stagedImageExpiresAt: string): VirtualStagingResponse {
    return {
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
        price: 450,
        imageUrl: 'https://storage.example.test/chair.webp',
      },
      stagedImageUrl: 'https://storage.example.test/staged.webp',
      stagedImageExpiresAt,
      quota: { limit: 10, remaining: 9 },
      metadata: { processingTimeMs: 250, productsFound: 1 },
    };
  }

  function expectGeneration() {
    return http.expectOne({ url: API_ENDPOINTS.AI.VIRTUAL_STAGING, method: 'POST' });
  }

  function switchAccounts(): void {
    authState.endSession();
    authState.startSession({
      accessToken: 'next-session',
      user: { id: 'next-shopper', email: 'next@example.test', role: 'consumer' },
    });
  }

  it('returns the API response and retains the selected market offer in the result', async () => {
    const response = responseFor('2026-11-16T11:00:00Z');
    const generation = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    const request = expectGeneration();
    expect(request.request.body).toMatchObject({ productId: selectedProduct.id });
    request.flush(response);

    await expect(generation).resolves.toEqual(response);
    expect(service.currentResult()).toEqual({
      stagedImageUrl: response.stagedImageUrl,
      stagedImageExpiresAt: response.stagedImageExpiresAt,
      selectedProduct,
    });
    expect(service.quota()).toEqual(response.quota);
  });

  it('retains the scene until the signed image expires and then releases the original image', async () => {
    const response = responseFor('2026-11-16T10:00:01Z');
    const generation = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expectGeneration().flush(response);
    await generation;

    vi.advanceTimersByTime(999);
    expect(service.getActiveResult()?.stagedImageUrl).toBe(response.stagedImageUrl);
    expect(service.originalImageUrl()).toBe('blob:room-image-1');

    vi.advanceTimersByTime(1);
    expect(service.currentResult()).toBeNull();
    expect(service.originalImageUrl()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');
    expect(service.quota()).toEqual(response.quota);
  });

  it.each(['2026-11-16T09:59:59Z', 'invalid date'])('discards a scene with expiration %s', async (expiry) => {
    const generation = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expectGeneration().flush(responseFor(expiry));
    await generation;

    expect(service.currentResult()).toBeNull();
    expect(service.originalImageUrl()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');
  });

  it('clears a visible scene and its quota before the next account loads its own quota', async () => {
    const generation = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expectGeneration().flush(responseFor('2026-11-16T11:00:00Z'));
    await generation;

    switchAccounts();

    expect(service.currentResult()).toBeNull();
    expect(service.originalImageUrl()).toBeNull();
    expect(service.quota()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');

    const newQuota = { limit: 10, remaining: 3 };
    const quota = firstValueFrom(service.getQuota());
    http.expectOne(`${API_ENDPOINTS.AI.VIRTUAL_STAGING}/quota`).flush(newQuota);
    await expect(quota).resolves.toEqual(newQuota);
    expect(service.quota()).toEqual(newQuota);
    expect(service.getActiveResult()).toBeNull();
  });

  it('cancels pending generation and quota requests from the old session', async () => {
    const generation = firstValueFrom(service.generateStagedRoom(room, selectedProduct), { defaultValue: null });
    const generationRequest = expectGeneration();
    const quota = firstValueFrom(service.getQuota(), { defaultValue: null });
    const quotaRequest = http.expectOne(`${API_ENDPOINTS.AI.VIRTUAL_STAGING}/quota`);

    switchAccounts();

    expect(generationRequest.cancelled).toBe(true);
    expect(quotaRequest.cancelled).toBe(true);
    await expect(generation).resolves.toBeNull();
    await expect(quota).resolves.toBeNull();
    expect(service.originalImageUrl()).toBeNull();
    expect(service.currentResult()).toBeNull();
    expect(service.quota()).toBeNull();
  });

  it('does not start old observables subscribed to after the account changes', async () => {
    const generation = service.generateStagedRoom(room, selectedProduct);
    const quota = service.getQuota();
    switchAccounts();

    await expect(firstValueFrom(generation, { defaultValue: null })).resolves.toBeNull();
    await expect(firstValueFrom(quota, { defaultValue: null })).resolves.toBeNull();
    http.expectNone(request => request.url.startsWith(API_ENDPOINTS.AI.VIRTUAL_STAGING));
    expect(service.originalImageUrl()).toBeNull();
  });

  it('replaces a previous scene and cancels its expiration timer when a new generation starts', async () => {
    const previous = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expectGeneration().flush(responseFor('2026-11-16T10:00:01Z'));
    await previous;

    const replacement = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expect(service.currentResult()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');
    const response = responseFor('2026-11-16T11:00:00Z');
    expectGeneration().flush(response);
    await replacement;
    vi.advanceTimersByTime(1_000);

    expect(service.currentResult()?.stagedImageExpiresAt).toBe(response.stagedImageExpiresAt);
    expect(service.originalImageUrl()).toBe('blob:room-image-2');
  });

  it('cancels a pending generation when a newer one starts', async () => {
    const previous = firstValueFrom(service.generateStagedRoom(room, selectedProduct), { defaultValue: null });
    const previousRequest = expectGeneration();

    const replacement = firstValueFrom(service.generateStagedRoom(room, selectedProduct));
    expectGeneration().flush(responseFor('2026-11-16T11:00:00Z'));

    expect(previousRequest.cancelled).toBe(true);
    await expect(previous).resolves.toBeNull();
    await replacement;
    expect(service.originalImageUrl()).toBe('blob:room-image-2');
    expect(service.currentResult()?.selectedProduct).toEqual(selectedProduct);
  });

  it('creates the preview on subscription and releases it when the request is cancelled', async () => {
    const run = service.generateStagedRoom(room, selectedProduct);
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    const cancelled = run.subscribe();
    const request = expectGeneration();
    expect(service.originalImageUrl()).toBe('blob:room-image-1');
    cancelled.unsubscribe();
    expect(request.cancelled).toBe(true);
    expect(service.originalImageUrl()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');

    const nextRoom = new File(['new room'], 'next.webp', { type: 'image/webp' });
    const retry = firstValueFrom(service.generateStagedRoom(nextRoom, selectedProduct));
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(nextRoom);
    expectGeneration().flush(responseFor('2026-11-16T11:00:00Z'));
    await retry;
    expect(service.originalImageUrl()).toBe('blob:room-image-2');
  });

  it('keeps a replacement started by the previous error handler alive after teardown', async () => {
    const nextRoom = new File(['new room'], 'next.webp', { type: 'image/webp' });
    let replacement: Promise<VirtualStagingResponse> | undefined;
    service.generateStagedRoom(room, selectedProduct).subscribe({
      error: () => { replacement = firstValueFrom(service.generateStagedRoom(nextRoom, selectedProduct)); },
    });
    expectGeneration().flush({}, { status: 503, statusText: 'Unavailable' });

    expect(service.originalImageUrl()).toBe('blob:room-image-2');
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:room-image-1');
    expectGeneration().flush(responseFor('2026-11-16T11:00:00Z'));
    await expect(replacement).resolves.toMatchObject({ quota: { remaining: 9 } });
    expect(service.originalImageUrl()).toBe('blob:room-image-2');
  });
});
