import { describe, expect, it } from 'vitest';
import type { OrdersApi } from './orders-api.js';
import { InMemoryOrdersApi } from './orders-api.js';
import { OrderNotFoundError, OrdersUnavailableError } from './orders.errors.js';
import { seedOrders } from './orders.seed.js';
import { OrdersService } from './orders.service.js';

const failingApi: OrdersApi = {
  findById: () => Promise.reject(new Error('connection refused')),
};

describe('OrdersService.findForCustomer', () => {
  const service = new OrdersService(new InMemoryOrdersApi(seedOrders));

  it("returns the customer's own order", async () => {
    const order = await service.findForCustomer('cust_001', 'ORD-1001');
    expect(order.id).toBe('ORD-1001');
    expect(order.status).toBe('shipped');
  });

  it('throws OrderNotFoundError for a missing order', async () => {
    await expect(service.findForCustomer('cust_001', 'ORD-9999')).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
  });

  it("throws the same error for another customer's order", async () => {
    await expect(service.findForCustomer('cust_001', 'ORD-2001')).rejects.toThrow(
      new OrderNotFoundError('ORD-2001'),
    );
  });

  it('throws OrdersUnavailableError when the API fails', async () => {
    const unavailable = new OrdersService(failingApi);
    await expect(unavailable.findForCustomer('cust_001', 'ORD-1001')).rejects.toBeInstanceOf(
      OrdersUnavailableError,
    );
  });
});
