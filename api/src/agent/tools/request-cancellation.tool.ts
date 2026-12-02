import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import {
  CancellationAlreadyRequestedError,
  CancellationDeclinedError,
  CancellationNotConfirmedError,
  NoPendingCancellationError,
  OrderNotCancellableError,
} from '../../cancellations/cancellations.errors.js';
import type {
  CancellationContext,
  CancellationsService,
} from '../../cancellations/cancellations.service.js';
import { mentionsCancellation } from '../../cancellations/confirmation.js';
import { orderIdSchema } from '../../orders/order.js';
import { OrderNotFoundError, OrdersUnavailableError } from '../../orders/orders.errors.js';
import { orderIdArgument } from './order-id-argument.js';
import { toolFailure, toolSuccess } from './tool-result.js';

// Context and raw message come from the request and the current turn. The model has no
// argument to claim the customer confirmed: confirmation is read from what the customer typed.
export function createRequestCancellationTool(
  cancellationsService: CancellationsService,
  context: CancellationContext,
  rawMessage: string,
) {
  return tool(
    async ({ orderId }) => {
      const parsedId = orderIdSchema.safeParse(orderId);
      if (!parsedId.success) {
        return toolFailure('invalid_order_id', 'Order id must be numeric, like 12345.');
      }
      try {
        return await confirmOrRequest(cancellationsService, context, parsedId.data, rawMessage);
      } catch (error) {
        return toFailure(error);
      }
    },
    {
      name: 'request_cancellation',
      description:
        "Starts or completes the cancellation of one of the current customer's orders. " +
        'The first call only creates a pending request; the cancellation is registered only ' +
        'after the customer explicitly confirms in a later message and this tool is called again.',
      schema: z.object({ orderId: orderIdArgument }),
    },
  );
}

async function confirmOrRequest(
  service: CancellationsService,
  context: CancellationContext,
  orderId: string,
  rawMessage: string,
): Promise<string> {
  try {
    const record = await service.confirmCancellation(context, orderId, rawMessage);
    return toolSuccess({
      status: 'cancellation_requested',
      orderId,
      requestedAt: record.requestedAt.toISOString(),
    });
  } catch (error) {
    if (!(error instanceof NoPendingCancellationError)) throw error;
  }
  if (!mentionsCancellation(rawMessage)) {
    return toolFailure(
      'cancellation_not_requested',
      'Nothing was cancelled: the customer has not asked to cancel in their own words. ' +
        'Ask them to say explicitly that they want to cancel the order.',
    );
  }
  const pending = await service.requestCancellation(context, orderId);
  return toolSuccess({
    status: 'pending_confirmation',
    orderId,
    expiresAt: pending.expiresAt.toISOString(),
    instruction:
      'Nothing was cancelled yet. Ask the customer to confirm explicitly, e.g. "sim, confirmo".',
  });
}

function toFailure(error: unknown): string {
  if (error instanceof CancellationDeclinedError) {
    return toolFailure(
      'cancellation_declined',
      'Nothing was cancelled: the customer said no, and the pending request was dropped.',
    );
  }
  if (error instanceof CancellationNotConfirmedError) {
    return toolFailure(
      'confirmation_required',
      'Nothing was cancelled: the customer did not explicitly confirm. Ask again, e.g. "sim, confirmo".',
    );
  }
  if (error instanceof OrderNotFoundError) {
    return toolFailure('order_not_found', 'No order with this id for the current customer.');
  }
  if (error instanceof OrderNotCancellableError) {
    return toolFailure(
      'order_not_cancellable',
      `Orders cannot be cancelled while ${error.status}.`,
    );
  }
  if (error instanceof CancellationAlreadyRequestedError) {
    return toolFailure('cancellation_already_requested', 'Cancellation was already requested.');
  }
  if (error instanceof OrdersUnavailableError) {
    return toolFailure('orders_unavailable', 'The orders system is unavailable right now.');
  }
  throw error;
}
