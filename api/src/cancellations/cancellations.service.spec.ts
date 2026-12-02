import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../orders/order.js';
import { InMemoryOrdersApi } from '../orders/orders-api.js';
import { OrderNotFoundError } from '../orders/orders.errors.js';
import { seedOrders } from '../orders/orders.seed.js';
import { OrdersService } from '../orders/orders.service.js';
import { InMemoryCancellationStore } from './cancellation-store.js';
import {
  CancellationAlreadyRequestedError,
  CancellationDeclinedError,
  CancellationNotConfirmedError,
  NoPendingCancellationError,
  OrderNotCancellableError,
} from './cancellations.errors.js';
import { type CancellationContext, CancellationsService } from './cancellations.service.js';

const ANA = 'customer-001';
const NOW = new Date('2026-11-27T12:00:00Z');
const turn1: CancellationContext = { customerId: ANA, sessionId: 's1', turnId: 't1' };
const turn2: CancellationContext = { ...turn1, turnId: 't2' };

function createService(orders: Order[] = seedOrders) {
  const store = new InMemoryCancellationStore();
  const service = new CancellationsService(new OrdersService(new InMemoryOrdersApi(orders)), store);
  return { store, service };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CancellationsService.requestCancellation', () => {
  it('creates a pending cancellation that expires in five minutes', async () => {
    const { store, service } = createService();
    const pending = await service.requestCancellation(turn1, '12345');

    expect(pending).toEqual({
      customerId: ANA,
      sessionId: 's1',
      turnId: 't1',
      orderId: '12345',
      expiresAt: new Date('2026-11-27T12:05:00Z'),
    });
    expect(await store.findPending(ANA, 's1')).toEqual(pending);
  });

  it('refuses an order whose status does not allow cancelling', async () => {
    const { store, service } = createService();

    await expect(service.requestCancellation(turn1, '12346')).rejects.toThrow(
      new OrderNotCancellableError('12346', 'shipped'),
    );
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it("refuses another customer's order as if it did not exist", async () => {
    const { store, service } = createService();

    await expect(service.requestCancellation(turn1, '54321')).rejects.toBeInstanceOf(
      OrderNotFoundError,
    );
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it('replaces the pending cancellation when a new one is requested in the same session', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');
    await service.requestCancellation(turn1, '12347');

    expect((await store.findPending(ANA, 's1'))?.orderId).toBe('12347');
  });

  it('refuses an order whose cancellation was already registered', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');
    await service.confirmCancellation(turn2, '12345', 'sim');

    await expect(service.requestCancellation(turn2, '12345')).rejects.toBeInstanceOf(
      CancellationAlreadyRequestedError,
    );
  });
});

describe('CancellationsService.discardUnanswered', () => {
  it('drops a pending request created in an earlier turn', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    await service.discardUnanswered(turn2, 'Qual o prazo de entrega?');

    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it('keeps a pending request created in the current turn', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    await service.discardUnanswered(turn1, 'Quero cancelar o pedido 12345');

    expect(await store.findPending(ANA, 's1')).toBeDefined();
  });

  it.each(['s', 'talvez'])(
    'carries the request over after an unclear reply like %j',
    async (reply) => {
      const { store, service } = createService();
      await service.requestCancellation(turn1, '12345');

      await service.discardUnanswered(turn2, reply);

      expect(await store.findPending(ANA, 's1')).toMatchObject({ orderId: '12345', turnId: 't2' });
    },
  );

  it.each(['não', 'Qual o prazo de entrega?'])(
    'drops the request after %j, which does not answer it',
    async (reply) => {
      const { store, service } = createService();
      await service.requestCancellation(turn1, '12345');

      await service.discardUnanswered(turn2, reply);

      expect(await store.findPending(ANA, 's1')).toBeUndefined();
    },
  );

  it('carries the request over when the customer asked to cancel again', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');
    await service.discardUnanswered(turn2, 'Quero cancelar o pedido 12345.');
    const turn3 = { ...turn1, turnId: 't3' };

    expect(await store.findPending(ANA, 's1')).toMatchObject({ orderId: '12345', turnId: 't2' });
    await expect(
      service.confirmCancellation(turn3, '12345', 'sim, confirmo'),
    ).resolves.toMatchObject({
      orderId: '12345',
    });
  });
});

describe('CancellationsService.confirmCancellation', () => {
  it('registers the cancellation and clears the pending request', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    const record = await service.confirmCancellation(turn2, '12345', 'Sim, pode cancelar');

    expect(record).toEqual({ customerId: ANA, orderId: '12345', requestedAt: NOW });
    expect(await store.findRecord('12345')).toEqual(record);
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
  });

  it('drops the pending request when the customer says no', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    await expect(
      service.confirmCancellation(turn2, '12345', 'Não, obrigado'),
    ).rejects.toBeInstanceOf(CancellationDeclinedError);
    expect(await store.findPending(ANA, 's1')).toBeUndefined();
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('does not register without an explicit confirmation and carries the request to the next turn', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    await expect(service.confirmCancellation(turn2, '12345', 'talvez')).rejects.toBeInstanceOf(
      CancellationNotConfirmedError,
    );
    expect(await store.findRecord('12345')).toBeUndefined();
    expect(await store.findPending(ANA, 's1')).toMatchObject({ orderId: '12345', turnId: 't2' });
  });

  it('refuses when nothing is pending', async () => {
    const { store, service } = createService();

    await expect(service.confirmCancellation(turn2, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('refuses confirming in the same turn the request was created', async () => {
    const { store, service } = createService();
    await service.requestCancellation(turn1, '12345');

    await expect(service.confirmCancellation(turn1, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
    expect(await store.findRecord('12345')).toBeUndefined();
  });

  it('refuses confirming a different order than the pending one', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');

    await expect(service.confirmCancellation(turn2, '12347', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
  });

  it('refuses confirming from another session', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');
    const otherSession = { ...turn2, sessionId: 's2' };

    await expect(service.confirmCancellation(otherSession, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
  });

  it('refuses confirming from another customer with the same session id', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');
    const bruno = { ...turn2, customerId: 'customer-002' };

    await expect(service.confirmCancellation(bruno, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
  });

  it('refuses an expired pending request', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');
    vi.advanceTimersByTime(5 * 60 * 1000);

    await expect(service.confirmCancellation(turn2, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
  });

  it('refuses a pending request that was not answered in the turn right after it', async () => {
    const { service } = createService();
    await service.requestCancellation(turn1, '12345');
    await service.discardUnanswered(turn2, 'Qual o prazo de entrega?');
    const turn3 = { ...turn1, turnId: 't3' };

    await expect(service.confirmCancellation(turn3, '12345', 'sim')).rejects.toBeInstanceOf(
      NoPendingCancellationError,
    );
  });

  it('refuses when the order shipped after the pending request was created', async () => {
    const orders = structuredClone(seedOrders);
    const { service } = createService(orders);
    await service.requestCancellation(turn1, '12345');
    const order = orders.find((candidate) => candidate.id === '12345');
    if (order) order.status = 'shipped';

    await expect(service.confirmCancellation(turn2, '12345', 'sim')).rejects.toBeInstanceOf(
      OrderNotCancellableError,
    );
  });
});
