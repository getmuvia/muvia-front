import { roomBudget } from './room-budget';
import { fitDesign } from './fit-design';
import { EMPTY_ROOM } from './room';
import { inspectLayout } from './spatial-layout';
import type { PlacedFurniture } from './room-furniture';

function piece(id: string, price: number, instanceId = id): PlacedFurniture {
  return {
    instanceId, position: [0,0,0], footprint: [1,1,1], locked: false, rotation: 0, scale: 1,
    product: {id, price, title: id, currencyCode: 'BOB', modelUrl: 'model.glb', primaryImage: null},
  };
}

describe('Room budget and measured placements', () => {
  it('counts every unit including locked furniture, grouped by store and product in cents', () => {
    const items = [piece('desk', 3999), piece('chair', 599.99),
      {...piece('chair', 599.99, 'second'), locked: true}, piece('shelf', 600)];
    const bill = roomBudget(items, id => id === 'shelf' ? 'b' : 'a');
    expect(bill?.total).toBe(5798.98);
    expect(bill?.count).toBe(4);
    expect(bill?.stores.map(store => store.subtotal)).toEqual([5198.98, 600]);
    expect(bill?.stores[0].lines[1]).toMatchObject({quantity: 2, cents: 119998});
  });

  it('never sums amounts from different markets in different currencies', () => {
    const chair = piece('chair', 30);
    expect(roomBudget([piece('desk', 10), {...chair, product: {...chair.product, currencyCode: 'USD'}}],
      () => 'a')).toBeNull();
  });

  it('repairs GLB overlap without moving locked pieces or changing scale', () => {
    const fixed = {...piece('desk', 40), locked: true};
    const layout = fitDesign(EMPTY_ROOM, [piece('chair', 20), fixed])!;
    expect(layout[1]).toBe(fixed);
    expect(layout[0].scale).toBe(1);
    expect(inspectLayout(EMPTY_ROOM, layout).conflicts).toEqual([]);
    expect(fitDesign(EMPTY_ROOM, [fixed, {...fixed, instanceId: 'second'}])).toBeNull();
  });
});
