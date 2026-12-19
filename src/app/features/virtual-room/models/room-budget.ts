import type { PlacedFurniture, RoomProductItem } from './room-furniture';

interface Line {
  product: RoomProductItem;
  quantity: number;
  cents: number;
}

export function roomBudget(items: readonly PlacedFurniture[], sellerOf: (id: string) => string | undefined) {
  const stores = new Map<string, Map<string, Line>>();
  const currency = items[0]?.product.currencyCode;
  let total = 0;
  for (const { product } of items) {
    if (product.currencyCode !== currency || !Number.isFinite(product.price) || product.price < 0) return null;
    const seller = sellerOf(product.id) ?? '';
    const lines = stores.get(seller) ?? new Map<string, Line>();
    stores.set(seller, lines);
    const line = lines.get(product.id) ?? { product, quantity: 0, cents: 0 };
    const cents = Math.round(product.price * 100);
    line.quantity++;
    line.cents += cents;
    total += cents;
    lines.set(product.id, line);
  }
  return { total: total / 100, currency, count: items.length,
    stores: Array.from(stores, ([id, lines]) => ({
      id, lines: [...lines.values()], subtotal: [...lines.values()].reduce((sum, line) => sum + line.cents, 0) / 100,
    })),
  };
}
