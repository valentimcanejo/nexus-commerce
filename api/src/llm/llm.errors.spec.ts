import { stampRetryable } from '@langchain/core/errors';
import { describe, expect, it } from 'vitest';
import { isTransientLlmError } from './llm.errors.js';
import { providerError } from './scripted-chat-model.js';

class APIConnectionError extends Error {}

describe('isTransientLlmError', () => {
  it.each([408, 429, 500, 503])('treats HTTP %i as transient', (status) => {
    expect(isTransientLlmError(providerError(status))).toBe(true);
  });

  it.each([400, 401, 403, 404])('treats HTTP %i as permanent', (status) => {
    expect(isTransientLlmError(providerError(status))).toBe(false);
  });

  it("follows LangChain's retryable mark over the status", () => {
    expect(isTransientLlmError(stampRetryable(new Error('timeout'), true))).toBe(true);
    expect(isTransientLlmError(stampRetryable(providerError(503), false))).toBe(false);
  });

  it('treats a network failure from the provider SDK as transient', () => {
    expect(isTransientLlmError(new APIConnectionError('Connection error.'))).toBe(true);
  });

  it('treats a bug in our code as permanent', () => {
    expect(isTransientLlmError(new TypeError('Cannot read properties of undefined'))).toBe(false);
  });
});
