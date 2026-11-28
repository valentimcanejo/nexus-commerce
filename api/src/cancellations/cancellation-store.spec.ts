import { describe, expect, it } from 'vitest';
import { InMemoryCancellationStore, type PendingCancellation } from './cancellation-store.js';

function pending(customerId: string, sessionId: string, orderId: string): PendingCancellation {
  return {
    customerId,
    sessionId,
    turnId: 't1',
    orderId,
    expiresAt: new Date('2026-11-27T12:05:00Z'),
  };
}

describe('InMemoryCancellationStore', () => {
  it('isolates pending cancellations by customer even with the same session id', async () => {
    const store = new InMemoryCancellationStore();
    await store.savePending(pending('customer-001', 's1', '12345'));

    expect(await store.findPending('customer-002', 's1')).toBeUndefined();
    expect((await store.findPending('customer-001', 's1'))?.orderId).toBe('12345');
  });

  it('deletes a pending cancellation', async () => {
    const store = new InMemoryCancellationStore();
    await store.savePending(pending('customer-001', 's1', '12345'));
    await store.deletePending('customer-001', 's1');

    expect(await store.findPending('customer-001', 's1')).toBeUndefined();
  });

  it('stores cancellation records by order', async () => {
    const store = new InMemoryCancellationStore();
    const record = { customerId: 'customer-001', orderId: '12345', requestedAt: new Date() };
    await store.saveRecord(record);

    expect(await store.findRecord('12345')).toEqual(record);
    expect(await store.findRecord('12347')).toBeUndefined();
  });
});
