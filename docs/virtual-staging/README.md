# Virtual Staging

A signed-in shopper selects a room photo and a catalog product with an image.
Muvia generates a scene with that product once the shopper confirms.

## Routes

- [`/virtual-staging`](../../src/app/features/virtual-staging/virtual-staging.ts)
  loads the remaining quota and the catalog picker. A link from a product can
  include its UUID in the `productId` query parameter.
- [`/virtual-staging/result`](../../src/app/features/virtual-staging/result/result.ts)
  compares the original and staged images, shows the selected offer, and supports
  downloading the staged image. If the active scene is unavailable, the page
  returns to the picker.

The [catalog store](../../src/app/features/virtual-staging/virtual-staging-catalog.store.ts)
loads catalog pages with `requireImage: true`. A linked product is resolved
through the product detail endpoint and uses the offer for the selected market.

## Generation and session

[`VirtualStagingService`](../../src/app/core/services/virtual-staging/virtual-staging.ts)
uses the following flow.

1. `getQuota()` reads `GET /ai/virtual-staging/quota`.
2. `generateStagedRoom(file, selectedProduct)` requests a private upload URL
   with `POST /ai/virtual-staging/upload-url` and uploads the photo to the signed
   URL with `PUT`.
3. The service posts the private object key and selected product ID to
   `POST /ai/virtual-staging`.
4. The response supplies the scene and its expiration. The service keeps the
   current scene and selected market offer in memory while the shopper opens a
   product and returns. Expiration releases the original image preview.

Quota and generation requests belong to the session that started them.
Signing out or changing accounts releases the photo preview, clears the result
and quota, and discards pending responses from the previous session.

## API models

The [current request and response types](../../src/app/core/models/ai/virtual-staging.models.ts)
define the payload. A generation request looks like this.

```json
{
  "gcsStorageKey": "virtual-staging/uploads/39833e54-1918-48f2-bbe8-ed3016779a04/c0c31ab6-5562-4aca-b284-c1906f4d7ff6.webp",
  "productId": "4b6ac6af-9ba0-4a86-8fab-1543160c6e1d",
  "preferredStyle": "modern"
}
```

Use the key returned by the private upload. The response includes `analysis`,
`selectedProduct`, `stagedImageUrl`, `stagedImageExpiresAt`, `quota`, and
`metadata`. The UI uses the catalog's selected offer for the result card and
the response's `quota.limit` and `quota.remaining` for usage.
