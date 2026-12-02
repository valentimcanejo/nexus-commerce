import { Inject, Injectable, Logger } from '@nestjs/common';
import { canCancel } from '../orders/order.js';
import { OrdersService } from '../orders/orders.service.js';
import {
  CANCELLATION_STORE,
  type CancellationRecord,
  type CancellationStore,
  type PendingCancellation,
} from './cancellation-store.js';
import {
  CancellationAlreadyRequestedError,
  CancellationDeclinedError,
  CancellationNotConfirmedError,
  NoPendingCancellationError,
  OrderNotCancellableError,
} from './cancellations.errors.js';
import {
  isDecline,
  isExplicitConfirmation,
  isUnclearReply,
  mentionsCancellation,
} from './confirmation.js';

const PENDING_TTL_MS = 5 * 60 * 1000;

// Comes from the authenticated request and the chat turn, never from the LLM.
export interface CancellationContext {
  customerId: string;
  sessionId: string;
  turnId: string;
}

@Injectable()
export class CancellationsService {
  private readonly logger = new Logger('Cancellations');

  constructor(
    private readonly ordersService: OrdersService,
    @Inject(CANCELLATION_STORE) private readonly store: CancellationStore,
  ) {}

  // First phase: nothing is cancelled here, only a pending request awaiting confirmation.
  async requestCancellation(
    context: CancellationContext,
    orderId: string,
  ): Promise<PendingCancellation> {
    await this.assertCancellable(context.customerId, orderId);

    const pending = {
      customerId: context.customerId,
      sessionId: context.sessionId,
      turnId: context.turnId,
      orderId,
      expiresAt: new Date(Date.now() + PENDING_TTL_MS),
    };
    await this.store.savePending(pending);
    return pending;
  }

  // Second phase: registers the cancellation only when a pending request for the same order
  // exists in this session, was created in an earlier turn, has not expired, and the
  // customer's raw message is an explicit confirmation.
  async confirmCancellation(
    context: CancellationContext,
    orderId: string,
    rawMessage: string,
  ): Promise<CancellationRecord> {
    const pending = await this.store.findPending(context.customerId, context.sessionId);
    if (!isConfirmable(pending, context, orderId)) throw new NoPendingCancellationError(orderId);
    if (isDecline(rawMessage)) {
      await this.store.deletePending(context.customerId, context.sessionId);
      throw new CancellationDeclinedError(orderId);
    }
    if (!isExplicitConfirmation(rawMessage)) {
      // The assistant asks again in this turn, so the request carries over to the next one.
      await this.store.savePending({ ...pending, turnId: context.turnId });
      throw new CancellationNotConfirmedError(orderId);
    }

    // Re-checked because the order may have shipped since the pending request was created.
    await this.assertCancellable(context.customerId, orderId);

    const record = { customerId: context.customerId, orderId, requestedAt: new Date() };
    await this.store.saveRecord(record);
    await this.store.deletePending(context.customerId, context.sessionId);
    this.logger.log('cancellation registered', {
      orderId,
      customerId: context.customerId,
      sessionId: context.sessionId,
    });
    return record;
  }

  findRequest(orderId: string): Promise<CancellationRecord | undefined> {
    return this.store.findRecord(orderId);
  }

  // Called when a chat turn ends. A pending request is answerable only in the turn right after
  // it was created: a "sim" given turns later may be answering a different question. The model
  // often just repeats its question without calling the tool, so the request carries over when
  // the customer asked to cancel again or gave an unclear reply ("s", "talvez"): the next "sim"
  // still answers the cancellation.
  async discardUnanswered(context: CancellationContext, rawMessage: string): Promise<void> {
    const pending = await this.store.findPending(context.customerId, context.sessionId);
    if (!pending || pending.turnId === context.turnId) return;
    if (mentionsCancellation(rawMessage) || isUnclearReply(rawMessage)) {
      await this.store.savePending({ ...pending, turnId: context.turnId });
      return;
    }
    await this.store.deletePending(context.customerId, context.sessionId);
  }

  private async assertCancellable(customerId: string, orderId: string): Promise<void> {
    const order = await this.ordersService.findForCustomer(customerId, orderId);
    if (await this.store.findRecord(order.id)) {
      throw new CancellationAlreadyRequestedError(order.id);
    }
    if (!canCancel(order)) throw new OrderNotCancellableError(order.id, order.status);
  }
}

function isConfirmable(
  pending: PendingCancellation | undefined,
  context: CancellationContext,
  orderId: string,
): pending is PendingCancellation {
  return (
    pending !== undefined &&
    pending.orderId === orderId &&
    pending.turnId !== context.turnId &&
    pending.expiresAt.getTime() > Date.now()
  );
}
