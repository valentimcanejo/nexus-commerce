import { describe, expect, it } from 'vitest';
import { seedOrders } from './orders.seed.js';

describe('seedOrders', () => {
  it.each(seedOrders)('$id total matches its items', (order) => {
    const itemsTotal = order.items.reduce(
      (sum, item) => sum + item.quantity * item.unitPriceCents,
      0,
    );
    expect(order.totalCents).toBe(itemsTotal);
  });

  it('has unique ids', () => {
    const ids = seedOrders.map((order) => order.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
