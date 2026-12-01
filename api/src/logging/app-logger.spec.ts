import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppLogger } from './app-logger.js';
import { runWithTraceId } from './trace-context.js';

function captureStdout() {
  const lines: Record<string, unknown>[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    lines.push(JSON.parse(String(chunk)) as Record<string, unknown>);
    return true;
  });
  return lines;
}

describe('AppLogger', () => {
  afterEach(() => vi.restoreAllMocks());

  it('adds the current trace id to every line', () => {
    const lines = captureStdout();
    const logger = new AppLogger();

    runWithTraceId('trace-1', () => {
      logger.log('turn completed', { steps: 2 }, 'Agent');
    });

    expect(lines[0]).toMatchObject({
      traceId: 'trace-1',
      level: 'log',
      context: 'Agent',
      message: 'turn completed',
      steps: 2,
    });
  });

  it('omits the trace id outside a request', () => {
    const lines = captureStdout();

    new AppLogger().log('server started');

    expect(lines[0]).not.toHaveProperty('traceId');
  });
});
