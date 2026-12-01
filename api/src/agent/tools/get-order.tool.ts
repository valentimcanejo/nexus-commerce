import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { CancellationRecord } from '../../cancellations/cancellation-store.js';
import type { CancellationsService } from '../../cancellations/cancellations.service.js';
import { canCancel, type Order, orderIdSchema } from '../../orders/order.js';
import { OrderNotFoundError, OrdersUnavailableError } from '../../orders/orders.errors.js';
import type { OrdersService } from '../../orders/orders.service.js';
import { orderIdArgument } from './order-id-argument.js';
import { toolFailure, toolSuccess } from './tool-result.js';

// The customer is bound here, from the authenticated request; the model only picks the order id.
export function createGetOrderTool(
  ordersService: OrdersService,
  cancellationsService: CancellationsService,
  customerId: string,
) {
  return tool(
    async ({ orderId }) => {
      const parsedId = orderIdSchema.safeParse(orderId);
      if (!parsedId.success) {
        return toolFailure('invalid_order_id', 'Order id must be numeric, like 12345.');
      }
      try {
        const order = await ordersService.findForCustomer(customerId, parsedId.data);
        const cancellation = await cancellationsService.findRequest(order.id);
        return toolSuccess(toOrderView(order, cancellation));
      } catch (error) {
        if (error instanceof OrderNotFoundError) {
          return toolFailure('order_not_found', 'No order with this id for the current customer.');
        }
        if (error instanceof OrdersUnavailableError) {
          return toolFailure('orders_unavailable', 'The orders system is unavailable right now.');
        }
        throw error;
      }
    },
    {
      name: 'get_order',
      description:
        "Looks up one of the current customer's orders by id: status, items, total, delivery " +
        'estimate and whether a cancellation was already requested.',
      // Validated inside the tool so a malformed id becomes a structured error, not an exception.
      schema: z.object({ orderId: orderIdArgument }),
    },
  );
}

// The orders API does not know about cancellation requests yet, so the status alone would still
// show a cancelled order as active and cancellable.
function toOrderView(order: Order, cancellation: CancellationRecord | undefined) {
  return {
    id: order.id,
    status: order.status,
    canCancel: canCancel(order) && !cancellation,
    cancellationRequestedAt: cancellation?.requestedAt.toISOString() ?? null,
    createdAt: order.createdAt,
    items: order.items,
    totalCents: order.totalCents,
    shipping: order.shipping,
  };
}
