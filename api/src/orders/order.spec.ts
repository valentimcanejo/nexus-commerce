import { describe, expect, it } from 'vitest';
import { canCancel, type Order } from './order.js';

describe('canCancel', () => {
  it.each<Order['status']>(['created', 'paid', 'delayed'])(
    'allows cancelling a %s order',
    (status) => {
      expect(canCancel({ status })).toBe(true);
    },
  );

  it.each<Order['status']>(['shipped', 'delivered', 'canceled'])(
    'refuses cancelling a %s order',
    (status) => {
      expect(canCancel({ status })).toBe(false);
    },
  );
});
