# Modular State Management with NgRx SignalStore

## Introduction
This document details the state management architecture implemented in the `itera-front` project. We have migrated from traditional services and monolithic stores to a **Modular Feature-based Architecture** using `@ngrx/signals`.

## Why NgRx SignalStore?
We chose NgRx SignalStore over traditional NgRx (Store/Effects) or plain RxJS Services for several key reasons:

1.  **Granular Reactivity**: Signals provide fine-grained reactivity. Unlike Observables which often require distinctUntilChanged() or complex stream management, Signals only trigger updates when values actually change, optimizing change detection in Angular 21+.
2.  **Boilerplate Reduction**: Traditional NgRx requires Actions, Reducers, Selectors, and Effects files. SignalStore colocates state, computed values, and methods in a single, cohesive unit whilte retaining scalability.
3.  **Type Safety & Inference**: TypeScript inference works exceptionally well with SignalStore, reducing the need for manual type arguments compared to generic Service subjects.
4.  **Declarative Features** let stores reuse logic such as request status through composition.

## Core Architecture
Reusable state logic is centralized in `src/app/core/store/features/`.

### Request state with `withRequestStatus`

[`withRequestStatus<TError>()`](../../src/app/core/store/features/with-request-status.ts) gives each store its own
`requestStatus` signal (`idle`, `loading`, `success`, or `error`), a typed `error` signal, and
the derived `isLoading()` and `isError()` signals. Stores apply `setIdle()`,
`setLoading()`, `setLoaded()`, and `setError(error)` to update request state
alongside the data returned by the request.

## Product request ownership

- [`SellerInventoryStore`](../../src/app/core/services/product/seller-inventory.store.ts)
  owns the current seller's inventory, loading state, and error. The seller
  profile provides the store and paginates its own displayed inventory.
- [`ProductDetailStore`](../../src/app/core/services/product/product-detail.store.ts)
  owns a single product and its request state. The public product page and the
  seller's editor each provide a separate instance. A new product ID cancels
  the previous request and clears the displayed product. Entering create mode
  cancels the pending request and resets the store to idle.
- `ProductCatalog` owns public search, filters, and pagination. The product page
  calls `ProductService` for related products, and the seller's form calls it
  to create or update a product.
