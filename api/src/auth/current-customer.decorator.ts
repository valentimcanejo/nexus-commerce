import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.guard.js';
import type { Customer } from './customers.js';

export const CurrentCustomer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Customer =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().customer,
);
