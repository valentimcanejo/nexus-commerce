import { describe, expect, it } from 'vitest';
import { InMemoryOrdersApi, UnavailableOrdersApi } from './orders-api.js';
import { seedOrders } from './orders.seed.js';

describe('InMemoryOrdersApi', () => {
  const api = new InMemoryOrdersApi(seedOrders);

  it('finds an order by id', async () => {
    const order = await api.findById('12345');
    expect(order?.customerId).toBe('customer-001');
    expect(order?.status).toBe('delayed');
  });

  it('returns undefined for an unknown id', async () => {
    expect(await api.findById('99999')).toBeUndefined();
  });

  it('returns a copy that does not affect stored data', async () => {
    const order = await api.findById('12345');
    if (order) order.status = 'canceled';

    expect((await api.findById('12345'))?.status).toBe('delayed');
  });
});

describe('UnavailableOrdersApi', () => {
  it('always rejects', async () => {
    await expect(new UnavailableOrdersApi().findById()).rejects.toThrow(
      'Simulated orders API outage',
    );
  });
});
