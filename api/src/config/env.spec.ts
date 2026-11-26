import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applies defaults when variables are missing', () => {
    expect(validateEnv({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      ORDERS_API_DOWN: false,
    });
  });

  it('parses ORDERS_API_DOWN from string', () => {
    expect(validateEnv({ ORDERS_API_DOWN: 'true' }).ORDERS_API_DOWN).toBe(true);
    expect(validateEnv({ ORDERS_API_DOWN: 'false' }).ORDERS_API_DOWN).toBe(false);
  });

  it('coerces PORT from string', () => {
    expect(validateEnv({ PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects a non-boolean ORDERS_API_DOWN', () => {
    expect(() => validateEnv({ ORDERS_API_DOWN: 'maybe' })).toThrow(/ORDERS_API_DOWN/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => validateEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
