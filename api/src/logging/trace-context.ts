import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage<string>();

export function runWithTraceId<T>(traceId: string, fn: () => T): T {
  return storage.run(traceId, fn);
}

export function currentTraceId(): string | undefined {
  return storage.getStore();
}
