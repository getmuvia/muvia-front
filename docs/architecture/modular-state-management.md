# Frontend state ownership with NgRx SignalStore

The frontend uses SignalStore for state owned by a feature or a shared request.
Stores expose signals for data and request state. Components derive values
needed for display and call store methods to start requests.

## Request status

[`withRequestStatus<TError>()`](../../src/app/core/store/features/with-request-status.ts)
adds the `requestStatus`, `error`, `isLoading`, and `isError` signals.
Use `setIdle()`, `setLoading()`, `setLoaded()`, and `setError(error)` to update
request status together with its data.

## Product state

| Owner | Responsibility |
| --- | --- |
| [`ProductDetailStore`](../../src/app/core/services/product/product-detail.store.ts) | Loads a single product. The public detail and seller editor each provide their own instance. A different ID cancels the previous request, and create mode resets the editor's product request to idle. |
| [`SellerInventoryStore`](../../src/app/core/services/product/seller-inventory.store.ts) | Loads the active seller's inventory. The seller profile paginates the loaded products in the view. |
| [`NewArrivalsStore`](../../src/app/core/services/product/new-arrivals.store.ts) | Holds the home page's new arrivals and refreshes them for the selected market. |
| [`ProductCatalog`](../../src/app/features/shop/product/product-list/product-catalog.ts) | Owns the catalog's route filters, category options, search mode, results, and pagination. |
| [`VirtualStagingCatalogStore`](../../src/app/features/virtual-staging/virtual-staging-catalog.store.ts) | Loads the products with images available for staging and resolves a product selected through the route. |

Use [`ProductService`](../../src/app/core/services/product/product.ts) for
individual API calls such as related-product searches, publication market
lookup, and product mutations.
