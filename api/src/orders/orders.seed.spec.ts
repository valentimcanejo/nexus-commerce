import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadOrders, seedOrders } from './orders.seed.js';

function writeTempJson(content: unknown): string {
  const file = join(mkdtempSync(join(tmpdir(), 'orders-')), 'orders.json');
  writeFileSync(file, JSON.stringify(content));
  return file;
}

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

describe('loadOrders', () => {
  it('rejects a file with an invalid order', () => {
    const file = writeTempJson([{ ...seedOrders[0], status: 'lost' }]);
    expect(() => loadOrders(file)).toThrow();
  });
});
