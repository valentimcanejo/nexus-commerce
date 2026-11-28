import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applies defaults when variables are missing', () => {
    expect(validateEnv({})).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      ORDERS_API_DOWN: false,
      LLM_PROVIDER: 'fake',
      OPENAI_MODEL: 'gpt-4.1-mini',
    });
  });

  it('requires OPENAI_API_KEY when LLM_PROVIDER=openai', () => {
    expect(() => validateEnv({ LLM_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
  });

  it('treats an empty OPENAI_API_KEY as missing', () => {
    expect(validateEnv({ OPENAI_API_KEY: '' }).OPENAI_API_KEY).toBeUndefined();
    expect(() => validateEnv({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: '' })).toThrow(
      /OPENAI_API_KEY/,
    );
  });

  it('accepts the openai provider with a key', () => {
    const env = validateEnv({ LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test' });
    expect(env.LLM_PROVIDER).toBe('openai');
    expect(env.OPENAI_API_KEY).toBe('sk-test');
  });

  it('rejects an unknown LLM_PROVIDER', () => {
    expect(() => validateEnv({ LLM_PROVIDER: 'anthropic' })).toThrow(/LLM_PROVIDER/);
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
