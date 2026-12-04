# Hybrid search

Hybrid search combines semantic and lexical matching for queries such as
`mesa de madera`. The catalog presents direct matches and displays related
suggestions in a separate list when the API supplies them.

## Entry points

- [`ShopSearch`](../../src/app/features/shop/components/search/shop-search.ts)
  opens from the storefront header. It uses the shared minimum query length
  and debounce, then calls the search service for up to 10 preview results.
  Arrow keys move between results. Enter opens the selected product or submits
  the phrase to `/products?search=...`. Escape closes the search panel.
- [`ProductList`](../../src/app/features/shop/product/product-list/product-list.ts)
  derives filters from `queryParamMap`. An explicit submission updates the
  `search` parameter. For example, submitting `quiero un escritorio` and then
  `que sea de madera` yields `quiero un escritorio, que sea de madera`.
- [`SearchInterpretation`](../../src/app/features/shop/search-interpretation/search-interpretation.ts)
  shows the applied category, material, price, and measurements when present.
  The header uses a compact read-only view. In the catalog, **Refine search**
  emits a revised phrase and `ProductList` writes it to the URL.

## Requests and filters

[`ProductCatalog`](../../src/app/features/shop/product/product-list/product-catalog.ts)
uses hybrid search for a valid text query and the product listing endpoint for
browsing without a text query. It uses the chosen condition and selectable
category when present. The measurement page writes `category`, `dimension`,
and `maxDimensionCm` to the catalog URL. The catalog requires a category and a
valid dimension and limit to apply this filter.

[`HybridSearchService`](../../src/app/core/services/search/hybrid-search.ts)
posts to `API_ENDPOINTS.AI.HYBRID_SEARCH`. The full catalog requests up to 20
results. The service supplies the selected market and locale, and the catalog
or header discards superseded requests when the search changes. The header
closes after a successful navigation.

[Hybrid search request and response](api-reference.md)
