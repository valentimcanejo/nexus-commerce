import { describe, expect, it } from 'vitest';
import { findCustomerByToken } from './customers.js';

describe('findCustomerByToken', () => {
  it('returns the customer bound to a known token', () => {
    expect(findCustomerByToken('tok_ana')).toEqual({ id: 'customer-001', name: 'Ana Souza' });
  });

  it('returns undefined for an unknown token', () => {
    expect(findCustomerByToken('tok_unknown')).toBeUndefined();
  });

  it('is case-sensitive', () => {
    expect(findCustomerByToken('TOK_ANA')).toBeUndefined();
  });
});
