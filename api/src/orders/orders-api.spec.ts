import { describe, expect, it } from 'vitest';
import { InMemoryOrdersApi, UnavailableOrdersApi } from './orders-api.js';
import { seedOrders } from './orders.seed.js';

describe('InMemoryOrdersApi', () => {
  const api = new InMemoryOrdersApi(seedOrders);

  it('finds an order by id', async () => {
    const order = await api.findById('ORD-1001');
    expect(order?.customerId).toBe('cust_001');
    expect(order?.status).toBe('shipped');
  });

  it('returns undefined for an unknown id', async () => {
    expect(await api.findById('ORD-9999')).toBeUndefined();
  });

  it('returns a copy that does not affect stored data', async () => {
    const order = await api.findById('ORD-1001');
    if (order) order.status = 'canceled';

    expect((await api.findById('ORD-1001'))?.status).toBe('shipped');
  });
});

describe('UnavailableOrdersApi', () => {
  it('always rejects', async () => {
    await expect(new UnavailableOrdersApi().findById()).rejects.toThrow(
      'Simulated orders API outage',
    );
  });
});
