import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';
import { runWithTraceId } from './trace-context.js';

export const TRACE_HEADER = 'X-Trace-Id';

// The id is client-controlled and ends up in log lines: restrict it to a safe charset.
const VALID_TRACE_ID = /^[\w.-]{1,64}$/;

function incomingTraceId(request: Request): string | undefined {
  const value = request.get(TRACE_HEADER);
  return value && VALID_TRACE_ID.test(value) ? value : undefined;
}

@Injectable()
export class TraceMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(request: Request, response: Response, next: NextFunction) {
    const traceId = incomingTraceId(request) ?? randomUUID();
    const startedAt = performance.now();
    response.setHeader(TRACE_HEADER, traceId);

    // 'finish' fires outside the async context, so the trace id is passed explicitly.
    response.on('finish', () => {
      this.logger.log('request completed', {
        traceId,
        method: request.method,
        path: request.path,
        status: response.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
        customerId: (request as Partial<AuthenticatedRequest>).customer?.id,
      });
    });

    runWithTraceId(traceId, next);
  }
}
