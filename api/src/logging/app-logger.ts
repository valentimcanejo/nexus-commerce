import { ConsoleLogger } from '@nestjs/common';
import { currentTraceId } from './trace-context.js';

type JsonLogOptions = Parameters<ConsoleLogger['getJsonLogObject']>[1];

export class AppLogger extends ConsoleLogger {
  constructor() {
    super({ json: true, flattenParams: true });
  }

  protected override getJsonLogObject(message: unknown, options: JsonLogOptions) {
    const logObject = super.getJsonLogObject(message, options);
    const traceId = currentTraceId();
    return traceId ? { traceId, ...logObject } : logObject;
  }
}
