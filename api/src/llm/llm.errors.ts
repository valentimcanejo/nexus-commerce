import { getRetryable } from '@langchain/core/errors';

export class LlmUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('The language model is unavailable', options);
    this.name = 'LlmUnavailableError';
  }
}

// "Try again in a moment" is only true when the provider is down, slow or rate limiting. A bad
// API key, an oversized context or a bug fails the same way on every retry, so it must surface
// as a server error instead of being reported as a temporary outage.
export function isTransientLlmError(error: unknown): boolean {
  const retryable = getRetryable(error);
  if (retryable !== undefined) return retryable;

  const status = statusOf(error);
  if (status !== undefined) return status === 408 || status === 429 || status >= 500;

  // The OpenAI SDK reports network failures with no status; LangChain matches on the class name too.
  return error instanceof Error && error.constructor.name === 'APIConnectionError';
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  return typeof error.status === 'number' ? error.status : undefined;
}
