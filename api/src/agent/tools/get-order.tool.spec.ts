import { describe, expect, it } from 'vitest';
import {
  InMemoryOrdersApi,
  type OrdersApi,
  UnavailableOrdersApi,
} from '../../orders/orders-api.js';
import { seedOrders } from '../../orders/orders.seed.js';
import { OrdersService } from '../../orders/orders.service.js';
import { createGetOrderTool } from './get-order.tool.js';

const ANA = 'customer-001';

async function call(
  customerId: string,
  args: unknown,
  api: OrdersApi = new InMemoryOrdersApi(seedOrders),
) {
  const tool = createGetOrderTool(new OrdersService(api), customerId);
  const result: unknown = await tool.invoke(args as { orderId: string });
  return JSON.parse(result as string) as Record<string, unknown>;
}

describe('get_order tool', () => {
  it("returns the customer's own order without exposing the customer id", async () => {
    const result = await call(ANA, { orderId: '12345' });

    expect(result).toMatchObject({
      ok: true,
      data: { id: '12345', status: 'delayed', canCancel: true },
    });
    expect(result.data).not.toHaveProperty('customerId');
  });

  it("returns order_not_found for another customer's order", async () => {
    expect(await call(ANA, { orderId: '54321' })).toMatchObject({
      ok: false,
      error: 'order_not_found',
    });
  });

  it('returns the same error for a missing order', async () => {
    const foreign = await call(ANA, { orderId: '54321' });
    const missing = await call(ANA, { orderId: '99999' });

    expect(missing).toEqual(foreign);
  });

  it('returns invalid_order_id for a non-numeric id', async () => {
    expect(await call(ANA, { orderId: 'abc' })).toMatchObject({
      ok: false,
      error: 'invalid_order_id',
    });
  });

  it('returns orders_unavailable when the orders API is down', async () => {
    expect(await call(ANA, { orderId: '12345' }, new UnavailableOrdersApi())).toMatchObject({
      ok: false,
      error: 'orders_unavailable',
    });
  });

  it('ignores extra arguments like a customer id injected by the model', async () => {
    const result = await call(ANA, { orderId: '54321', customerId: 'customer-002' });

    expect(result).toMatchObject({ ok: false, error: 'order_not_found' });
  });
});
