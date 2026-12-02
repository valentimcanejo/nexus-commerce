import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const withKey = { OPENAI_API_KEY: 'sk-test' };

describe('validateEnv', () => {
  it('applies defaults when only the api key is set', () => {
    expect(validateEnv(withKey)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      ORDERS_API_DOWN: false,
      LLM_PROVIDER: 'openai',
      OPENAI_API_KEY: 'sk-test',
      OPENAI_MODEL: 'gpt-4.1-mini',
      STORE: 'memory',
    });
  });

  it('accepts STORE=redis with a redis URL', () => {
    const env = validateEnv({ ...withKey, STORE: 'redis', REDIS_URL: 'redis://localhost:6379' });
    expect(env.STORE).toBe('redis');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
  });

  it('requires REDIS_URL when STORE=redis', () => {
    expect(() => validateEnv({ ...withKey, STORE: 'redis' })).toThrow(/REDIS_URL/);
    expect(() => validateEnv({ ...withKey, STORE: 'redis', REDIS_URL: '' })).toThrow(/REDIS_URL/);
  });

  it('rejects a REDIS_URL that is not a redis URL', () => {
    expect(() =>
      validateEnv({ ...withKey, STORE: 'redis', REDIS_URL: 'http://localhost:6379' }),
    ).toThrow(/REDIS_URL/);
  });

  it('rejects an unknown STORE', () => {
    expect(() => validateEnv({ ...withKey, STORE: 'postgres' })).toThrow(/STORE/);
  });

  it('requires OPENAI_API_KEY for the default openai provider', () => {
    expect(() => validateEnv({})).toThrow(/OPENAI_API_KEY/);
  });

  it('treats an empty OPENAI_API_KEY as missing', () => {
    expect(() => validateEnv({ OPENAI_API_KEY: '' })).toThrow(/OPENAI_API_KEY/);
  });

  it('accepts the fake provider without a key outside production', () => {
    expect(validateEnv({ NODE_ENV: 'development', LLM_PROVIDER: 'fake' }).LLM_PROVIDER).toBe(
      'fake',
    );
    const env = validateEnv({ NODE_ENV: 'test', LLM_PROVIDER: 'fake' });
    expect(env.LLM_PROVIDER).toBe('fake');
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });

  it('rejects the fake provider in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production', LLM_PROVIDER: 'fake' })).toThrow(
      /LLM_PROVIDER=fake/,
    );
  });

  it('rejects an unknown LLM_PROVIDER', () => {
    expect(() => validateEnv({ ...withKey, LLM_PROVIDER: 'anthropic' })).toThrow(/LLM_PROVIDER/);
  });

  it('parses ORDERS_API_DOWN from string', () => {
    expect(validateEnv({ ...withKey, ORDERS_API_DOWN: 'true' }).ORDERS_API_DOWN).toBe(true);
    expect(validateEnv({ ...withKey, ORDERS_API_DOWN: 'false' }).ORDERS_API_DOWN).toBe(false);
  });

  it('coerces PORT from string', () => {
    expect(validateEnv({ ...withKey, PORT: '8080' }).PORT).toBe(8080);
  });

  it('rejects an invalid PORT', () => {
    expect(() => validateEnv({ ...withKey, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects a non-boolean ORDERS_API_DOWN', () => {
    expect(() => validateEnv({ ...withKey, ORDERS_API_DOWN: 'maybe' })).toThrow(/ORDERS_API_DOWN/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => validateEnv({ ...withKey, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });
});
