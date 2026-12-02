import { describe, expect, it } from 'vitest';
import { InMemoryCancellationStore } from '../../cancellations/cancellation-store.js';
import {
  type CancellationContext,
  CancellationsService,
} from '../../cancellations/cancellations.service.js';
import {
  InMemoryOrdersApi,
  type OrdersApi,
  UnavailableOrdersApi,
} from '../../orders/orders-api.js';
import { seedOrders } from '../../orders/orders.seed.js';
import { OrdersService } from '../../orders/orders.service.js';
import { createRequestCancellationTool } from './request-cancellation.tool.js';

const turn1: CancellationContext = { customerId: 'customer-001', sessionId: 's1', turnId: 't1' };
const turn2: CancellationContext = { ...turn1, turnId: 't2' };

function setup(api: OrdersApi = new InMemoryOrdersApi(seedOrders)) {
  const store = new InMemoryCancellationStore();
  const service = new CancellationsService(new OrdersService(api), store);

  async function call(context: CancellationContext, rawMessage: string, args: unknown) {
    const tool = createRequestCancellationTool(service, context, rawMessage);
    const result: unknown = await tool.invoke(args as { orderId: string });
    return JSON.parse(result as string) as Record<string, unknown>;
  }

  return { store, call };
}

describe('request_cancellation tool', () => {
  it('only creates a pending request on the first call', async () => {
    const { store, call } = setup();

    const result = await call(turn1, 'Quero cancelar o pedido 12345', { orderId: '12345' });

    expect(result).toMatchObject({
      ok: true,
      data: { status: 'pending_confirmation', orderId: '12345' },
    });
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('accepts the order id sent as a JSON number', async () => {
    const { call } = setup();

    expect(await call(turn1, 'Quero cancelar o pedido 12345', { orderId: 12345 })).toMatchObject({
      ok: true,
      data: { status: 'pending_confirmation', orderId: '12345' },
    });
  });

  it('registers the cancellation after an explicit confirmation in a later turn', async () => {
    const { store, call } = setup();
    await call(turn1, 'Quero cancelar o pedido 12345', { orderId: '12345' });

    const result = await call(turn2, 'sim, confirmo', { orderId: '12345' });

    expect(result).toMatchObject({
      ok: true,
      data: { status: 'cancellation_requested', orderId: '12345' },
    });
    expect(await store.findRecord('12345')).toMatchObject({ customerId: 'customer-001' });
  });

  it('does not confirm within the same turn, even if the message says yes', async () => {
    const { store, call } = setup();
    await call(turn1, 'Sim, quero cancelar o 12345', { orderId: '12345' });

    const result = await call(turn1, 'Sim, quero cancelar o 12345', { orderId: '12345' });

    expect(result).toMatchObject({ data: { status: 'pending_confirmation' } });
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('does not open a cancellation the customer did not ask for', async () => {
    const { store, call } = setup();

    const result = await call(turn1, 'Como faço para trocar o produto do pedido 12345?', {
      orderId: '12345',
    });

    expect(result).toMatchObject({ ok: false, error: 'cancellation_not_requested' });
    expect(await store.findPending('customer-001', 's1')).toBeUndefined();
  });

  it('asks again when the later message is not an explicit confirmation', async () => {
    const { store, call } = setup();
    await call(turn1, 'Quero cancelar o pedido 12345', { orderId: '12345' });

    const result = await call(turn2, 'acho que sim?', { orderId: '12345' });

    expect(result).toMatchObject({ ok: false, error: 'confirmation_required' });
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('drops the request when the customer says no', async () => {
    const { store, call } = setup();
    await call(turn1, 'Quero cancelar o pedido 12345', { orderId: '12345' });

    const result = await call(turn2, 'não', { orderId: '12345' });

    expect(result).toMatchObject({ ok: false, error: 'cancellation_declined' });
    expect(await store.findPending('customer-001', 's1')).toBeUndefined();
  });

  it('ignores a confirmation flag injected by the model', async () => {
    const { store, call } = setup();

    const result = await call(turn1, 'Quero cancelar o pedido 12345', {
      orderId: '12345',
      confirmed: true,
    });

    expect(result).toMatchObject({ data: { status: 'pending_confirmation' } });
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it("returns order_not_found for another customer's order", async () => {
    const { call } = setup();

    expect(await call(turn1, 'cancelar 54321', { orderId: '54321' })).toMatchObject({
      ok: false,
      error: 'order_not_found',
    });
  });

  it('returns order_not_cancellable for a shipped order', async () => {
    const { call } = setup();

    expect(await call(turn1, 'cancelar 12346', { orderId: '12346' })).toMatchObject({
      ok: false,
      error: 'order_not_cancellable',
    });
  });

  it('returns cancellation_already_requested for a repeated cancellation', async () => {
    const { call } = setup();
    await call(turn1, 'cancelar 12345', { orderId: '12345' });
    await call(turn2, 'sim, confirmo', { orderId: '12345' });

    const result = await call({ ...turn1, turnId: 't3' }, 'cancelar 12345', { orderId: '12345' });

    expect(result).toMatchObject({ ok: false, error: 'cancellation_already_requested' });
  });

  it('returns invalid_order_id for a non-numeric id', async () => {
    const { call } = setup();

    expect(await call(turn1, 'cancelar', { orderId: 'abc' })).toMatchObject({
      ok: false,
      error: 'invalid_order_id',
    });
  });

  it('returns orders_unavailable when the orders API is down', async () => {
    const { call } = setup(new UnavailableOrdersApi());

    expect(await call(turn1, 'cancelar 12345', { orderId: '12345' })).toMatchObject({
      ok: false,
      error: 'orders_unavailable',
    });
  });
});
