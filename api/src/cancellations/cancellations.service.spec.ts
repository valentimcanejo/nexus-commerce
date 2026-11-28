import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryOrdersApi } from '../orders/orders-api.js';
import { OrderNotFoundError } from '../orders/orders.errors.js';
import { seedOrders } from '../orders/orders.seed.js';
import { OrdersService } from '../orders/orders.service.js';
import { InMemoryCancellationStore } from './cancellation-store.js';
import { OrderNotCancellableError } from './cancellations.errors.js';
import { CancellationsService } from './cancellations.service.js';

const ANA = 'customer-001';
const NOW = new Date('2026-11-27T12:00:00Z');

describe('CancellationsService.requestCancellation', () => {
  let store: InMemoryCancellationStore;
  let service: CancellationsService;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    store = new InMemoryCancellationStore();
    service = new CancellationsService(new OrdersService(new InMemoryOrdersApi(seedOrders)), store);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates a pending cancellation that expires in five minutes', async () => {
    const pending = await service.requestCancellation(ANA, 's1', '12345');

    expect(pending).toEqual({
      customerId: ANA,
      sessionId: 's1',
      orderId: '12345',
      expiresAt: new Date('2026-11-27T12:05:00Z'),
    });
    expect(await store.findPending(ANA, 's1')).toEqual(pending);
  });

  it('refuses an order whose status does not allow cancelling', async () => {
    await expect(service.requestCancellation(ANA, 's1', '12346')).rejects.toThrow(
      new OrderNotCancellableError('12346', 'shipped'),
    );
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it("refuses another customer's order as if it did not exist", async () => {
    await expect(service.requestCancellation(ANA, 's1', '54321')).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it('replaces the pending cancellation when a new one is requested in the same session', async () => {
    await service.requestCancellation(ANA, 's1', '12345');
    await service.requestCancellation(ANA, 's1', '12347');

    expect((await store.findPending(ANA, 's1'))?.orderId).toBe('12347');
  });
});
