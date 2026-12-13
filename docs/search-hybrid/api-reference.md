# Hybrid search API

`POST /ai/hybrid`

The [frontend contract](../../src/app/core/models/search/hybrid-search.model.ts)
defines the request, interpretation, and product result.
[`HybridSearchService`](../../src/app/core/services/search/hybrid-search.ts)
supplies the market and locale.

## Request

This example searches the Bolivian catalog for new desks with a maximum depth
of 60 cm.

```json
{
  "query": "escritorio de madera",
  "limit": 20,
  "condition": "NEW",
  "marketCode": "BO",
  "locale": "es-BO",
  "categoryCode": "DESK",
  "dimension": "depth",
  "maxDimensionCm": 60
}
```

The `query` is required. The header requests 10 preview results. The catalog
can supply `condition`, `categoryCode`, and the pair `dimension` and
`maxDimensionCm`. Allowed dimensions are `width`, `height`, and `depth`.

## Response

`HybridSearchResponse` contains `query`, `interpretation`, `results`, and
`count`. The API may also return `relatedResults` for broader suggestions.
Each result pairs `price` with `currencyCode` and carries its category, image,
availability, relevance score, and match type.

The interpretation contains a summary and a source. It may also include a
category, material, price limits, and an array of `measurements`. Each
measurement has a dimension and an optional inclusive or exclusive minimum
and maximum, expressed in centimeters.

```json
{
  "summary": "Escritorios de madera con hasta 60 cm de profundidad",
  "source": "ai",
  "category": { "code": "DESK", "label": "Escritorios" },
  "material": { "label": "Madera" },
  "measurements": [
    {
      "dimension": "depth",
      "maximum": { "valueCm": 60, "inclusive": true }
    }
  ]
}
```

The interpretation component formats the structured fields in the selected
interface language and uses the summary when there are no fields to display.
