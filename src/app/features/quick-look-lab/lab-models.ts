import { inject, Injectable, signal } from '@angular/core';
import { map } from 'rxjs';
import { findProductModel } from '@core/models/product/product-model';
import type { ProductSummary } from '@core/models/product/product-summary';
import { ProductService } from '@core/services/product/product';
import type { ArItem } from '@features/ar-space/ar-item';
import type { ModelPair } from './usdz-package';

interface LabItem extends ArItem {
  readonly quickLookUrl: string;
}

// Keep the same pair across trials, without retaining large model buffers after navigation.
@Injectable({ providedIn: 'root' })
export class LabModels {
  private readonly products = inject(ProductService);
  readonly catalog = signal(false);
  readonly items = signal<readonly LabItem[]>([]);

  resolve({ id, title, primaryImage }: ProductSummary) {
    return this.products.getProductById(id, { errorFeedback: 'local' }).pipe(
      map(product => {
        const url = findProductModel(product.assets, 'usdz')?.url;
        return url && /^https?:\/\//i.test(url) ? { id, title, primaryImage, quickLookUrl: url } : null;
      }),
    );
  }

  async load(items: readonly LabItem[], signal: AbortSignal): Promise<ModelPair> {
    return Promise.all([
      this.download(items[0].quickLookUrl, signal),
      this.download(items[1].quickLookUrl, signal),
    ]);
  }

  private async download(url: string, signal: AbortSignal): Promise<Uint8Array> {
    const response = await fetch(url, { signal, credentials: 'omit' });
    if (!response.ok) throw new Error('Model download failed');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 64 || new DataView(bytes.buffer).getUint32(0, true) !== 0x04034b50) {
      throw new Error('Expected a USDZ package');
    }
    return bytes;
  }
}
