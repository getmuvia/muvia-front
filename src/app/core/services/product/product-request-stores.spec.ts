import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { HTTP_ERROR_FEEDBACK, HTTP_ERROR_TELEMETRY } from '@core/models/errors/http-error-feedback';
import { productFixture } from '@features/shop/product/product-detail/testing/product-fixture';
import { ProductDetailStore } from './product-detail.store';
import { SellerInventoryStore } from './seller-inventory.store';

describe('Scoped product requests', () => {
  let http: HttpTestingController;
  let inventory: InstanceType<typeof SellerInventoryStore>;
  let detail: InstanceType<typeof ProductDetailStore>;

  const currentId = 'c0c31ab6-5562-4aca-b284-c1906f4d7ff6';
  const slowId = '901aacb7-965b-4297-8393-d9b88202baeb';
  const missingId = '26071219-7d5d-4efe-a53c-96c8897fc8ac';
  const inventoryUrl = API_ENDPOINTS.PRODUCTS.MY_PRODUCTS;
  const detailUrl = (id: string) => `${API_ENDPOINTS.PRODUCTS.BASE}/${id}`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        SellerInventoryStore,
        ProductDetailStore,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    inventory = TestBed.inject(SellerInventoryStore);
    detail = TestBed.inject(ProductDetailStore);
  });

  afterEach(() => http.verify());

  it('keeps inventory failures and retries independent of a successful detail request', () => {
    const item = productFixture({ id: currentId });
    inventory.loadUserProducts();
    detail.loadProduct(item.id);
    expect(inventory.isLoading()).toBe(true);
    expect(detail.isLoading()).toBe(true);

    const failedInventory = http.expectOne(inventoryUrl);
    expect(failedInventory.request.context.get(HTTP_ERROR_FEEDBACK)).toBe('local');
    failedInventory.flush({}, { status: 503, statusText: 'Service Unavailable' });
    expect(inventory.error()).toMatchObject({ kind: 'server', status: 503, retryable: true });
    expect(detail.isLoading()).toBe(true);

    http.expectOne(detailUrl(item.id)).flush(item);
    expect(detail.product()).toEqual(item);
    expect(detail.requestStatus()).toBe('success');
    expect(inventory.isError()).toBe(true);

    inventory.loadUserProducts();
    expect(inventory.error()).toBeNull();
    http.expectOne(inventoryUrl).flush([item]);
    expect(inventory.products()).toEqual([item]);
    expect(inventory.requestStatus()).toBe('success');
    expect(detail.product()).toEqual(item);
  });

  it('clears the old product and cancels a superseded detail request', () => {
    const oldItem = productFixture({ id: currentId });
    detail.loadProduct(oldItem.id);
    http.expectOne(detailUrl(oldItem.id)).flush(oldItem);
    expect(detail.product()).toEqual(oldItem);

    detail.loadProduct(slowId);
    const slowRequest = http.expectOne(detailUrl(slowId));
    expect(detail.product()).toBeNull();
    detail.loadProduct(missingId);
    expect(slowRequest.cancelled).toBe(true);

    const missing = http.expectOne(detailUrl(missingId));
    expect(missing.request.context.get(HTTP_ERROR_FEEDBACK)).toBe('local');
    expect(missing.request.context.get(HTTP_ERROR_TELEMETRY).expectedStatuses).toEqual([404]);
    missing.flush(
      { code: 'PRODUCT_NOT_FOUND', correlationId: 'not-found-request' },
      { status: 404, statusText: 'Not Found' },
    );
    expect(detail.error()).toMatchObject({
      kind: 'not-found',
      message: 'errors.productNotFound',
      code: 'PRODUCT_NOT_FOUND',
      retryable: false,
      correlationId: 'not-found-request',
    });
    expect(detail.product()).toBeNull();
    expect(inventory.requestStatus()).toBe('idle');
  });

  it('rejects a malformed product link locally with the usual not-found state', () => {
    detail.loadProduct('incomplete-id');

    http.expectNone(request => request.url.startsWith(API_ENDPOINTS.PRODUCTS.BASE));
    expect(detail.error()).toMatchObject({ kind: 'not-found', message: 'errors.productNotFound', retryable: false });
    expect(detail.product()).toBeNull();
  });

  it('can reload the same product after a connection failure', () => {
    const item = productFixture({ id: currentId });
    detail.loadProduct(item.id);
    http.expectOne(detailUrl(item.id)).error(new ProgressEvent('error'));
    expect(detail.error()).toMatchObject({ kind: 'network', retryable: true });

    detail.loadProduct(item.id);
    expect(detail.isLoading()).toBe(true);
    expect(detail.error()).toBeNull();
    http.expectOne(detailUrl(item.id)).flush(item);
    expect(detail.product()).toEqual(item);
    expect(detail.requestStatus()).toBe('success');
  });

  it('resets to idle and cancels the pending product when the editor clears its ID', () => {
    detail.loadProduct(currentId);
    const pending = http.expectOne(detailUrl(currentId));

    detail.loadProduct(null);
    expect(pending.cancelled).toBe(true);
    expect(detail.requestStatus()).toBe('idle');
    expect(detail.product()).toBeNull();
    expect(detail.error()).toBeNull();
  });

  it('cancels requests when the store providers are destroyed', () => {
    const routeInjector = createEnvironmentInjector(
      [SellerInventoryStore, ProductDetailStore],
      TestBed.inject(EnvironmentInjector),
    );

    routeInjector.get(SellerInventoryStore).loadUserProducts();
    routeInjector.get(ProductDetailStore).loadProduct(currentId);
    const inventoryRequest = http.expectOne(inventoryUrl);
    const detailRequest = http.expectOne(detailUrl(currentId));

    routeInjector.destroy();
    expect(inventoryRequest.cancelled).toBe(true);
    expect(detailRequest.cancelled).toBe(true);
  });
});
