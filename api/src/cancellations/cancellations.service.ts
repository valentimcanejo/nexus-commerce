import { Inject, Injectable } from '@nestjs/common';
import { canCancel } from '../orders/order.js';
import { OrdersService } from '../orders/orders.service.js';
import {
  CANCELLATION_STORE,
  type CancellationStore,
  type PendingCancellation,
} from './cancellation-store.js';
import { OrderNotCancellableError } from './cancellations.errors.js';

const PENDING_TTL_MS = 5 * 60 * 1000;

@Injectable()
export class CancellationsService {
  constructor(
    private readonly ordersService: OrdersService,
    @Inject(CANCELLATION_STORE) private readonly store: CancellationStore,
  ) {}

  // First phase only: nothing is cancelled here. The pending request must be confirmed by the
  // customer in a later turn of the same session before it is registered.
  async requestCancellation(
    customerId: string,
    sessionId: string,
    orderId: string,
  ): Promise<PendingCancellation> {
    const order = await this.ordersService.findForCustomer(customerId, orderId);
    if (!canCancel(order)) throw new OrderNotCancellableError(order.id, order.status);

    const pending = {
      customerId,
      sessionId,
      orderId: order.id,
      expiresAt: new Date(Date.now() + PENDING_TTL_MS),
    };
    await this.store.savePending(pending);
    return pending;
  }
}
