import { toJSONSchema } from 'zod';
import { describe, expect, it } from 'vitest';
import { orderIdArgument } from './order-id-argument.js';

describe('orderIdArgument', () => {
  it('turns a numeric id into a string', () => {
    expect(orderIdArgument.parse(12345)).toBe('12345');
  });

  it('is still described to the model as a string', () => {
    expect(toJSONSchema(orderIdArgument)).toMatchObject({ type: 'string' });
  });
});
