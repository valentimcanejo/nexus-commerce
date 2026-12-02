import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Res,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentCustomer } from '../auth/current-customer.decorator.js';
import type { Customer } from '../auth/customers.js';
import { orderIdSchema } from '../orders/order.js';
import { OrderNotFoundError, OrdersUnavailableError } from '../orders/orders.errors.js';
import {
  CancellationAlreadyRequestedError,
  CancellationDeclinedError,
  CancellationNotConfirmedError,
  NoPendingCancellationError,
  OrderNotCancellableError,
} from './cancellations.errors.js';
import { type CancellationContext, CancellationsService } from './cancellations.service.js';

const sessionIdSchema = z.string().min(1).max(100);
const bodySchema = z.object({ confirmation: z.string().max(500).optional() }).optional();

type CancellationResponse =
  | { status: 'pending_confirmation'; orderId: string; expiresAt: Date }
  | { status: 'cancellation_requested'; orderId: string; requestedAt: Date }
  | { status: 'cancellation_declined'; orderId: string };

@Controller('orders')
export class CancellationsController {
  constructor(private readonly cancellationsService: CancellationsService) {}

  // Without a body this is phase one (creates a pending request, 202); with
  // { confirmation } it is phase two (registers the cancellation, 201).
  @Post(':id/cancellation-request')
  async request(
    @CurrentCustomer() customer: Customer,
    @Param('id') id: string,
    @Headers('x-session-id') sessionId: unknown,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CancellationResponse> {
    const orderId = parseOrNull(orderIdSchema, id);
    if (!orderId) throw new BadRequestException('Invalid order id');
    const session = parseOrNull(sessionIdSchema, sessionId);
    if (!session) throw new BadRequestException('Missing or invalid X-Session-Id header');
    const parsedBody = bodySchema.safeParse(body);
    if (!parsedBody.success) throw new BadRequestException('Invalid request body');

    // Each HTTP request is its own turn, so confirming always needs a second request.
    const context = { customerId: customer.id, sessionId: session, turnId: randomUUID() };
    const confirmation = parsedBody.data?.confirmation;

    try {
      if (confirmation === undefined) {
        res.status(HttpStatus.ACCEPTED);
        return await this.requestPending(context, orderId);
      }
      res.status(HttpStatus.CREATED);
      return await this.confirm(context, orderId, confirmation);
    } catch (error) {
      // Saying no is a valid answer, not a failure: the pending request is simply dropped.
      if (error instanceof CancellationDeclinedError) {
        res.status(HttpStatus.OK);
        return { status: 'cancellation_declined', orderId };
      }
      throw toHttpError(error);
    }
  }

  private async requestPending(
    context: CancellationContext,
    orderId: string,
  ): Promise<CancellationResponse> {
    const pending = await this.cancellationsService.requestCancellation(context, orderId);
    return { status: 'pending_confirmation', orderId, expiresAt: pending.expiresAt };
  }

  private async confirm(
    context: CancellationContext,
    orderId: string,
    confirmation: string,
  ): Promise<CancellationResponse> {
    const record = await this.cancellationsService.confirmCancellation(
      context,
      orderId,
      confirmation,
    );
    return { status: 'cancellation_requested', orderId, requestedAt: record.requestedAt };
  }
}

function parseOrNull<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toHttpError(error: unknown): unknown {
  if (error instanceof OrderNotFoundError) return new NotFoundException('Order not found');
  if (error instanceof OrdersUnavailableError) {
    return new ServiceUnavailableException('Orders service is unavailable');
  }
  if (error instanceof OrderNotCancellableError) {
    return new ConflictException(`Order cannot be cancelled while ${error.status}`);
  }
  if (error instanceof CancellationAlreadyRequestedError) {
    return new ConflictException('Cancellation was already requested for this order');
  }
  if (error instanceof NoPendingCancellationError) {
    return new ConflictException('No pending cancellation awaiting confirmation for this order');
  }
  if (error instanceof CancellationNotConfirmedError) {
    return new UnprocessableEntityException('Confirmation was not explicit; nothing was cancelled');
  }
  return error;
}
