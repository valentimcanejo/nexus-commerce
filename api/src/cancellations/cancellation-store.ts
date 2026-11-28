export const CANCELLATION_STORE = Symbol('CANCELLATION_STORE');

export interface PendingCancellation {
  customerId: string;
  sessionId: string;
  orderId: string;
  expiresAt: Date;
}

export interface CancellationStore {
  savePending(pending: PendingCancellation): Promise<void>;
  findPending(customerId: string, sessionId: string): Promise<PendingCancellation | undefined>;
  deletePending(customerId: string, sessionId: string): Promise<void>;
}

export class InMemoryCancellationStore implements CancellationStore {
  private readonly pendingBySession = new Map<string, PendingCancellation>();

  savePending(pending: PendingCancellation): Promise<void> {
    this.pendingBySession.set(sessionKey(pending.customerId, pending.sessionId), pending);
    return Promise.resolve();
  }

  findPending(customerId: string, sessionId: string): Promise<PendingCancellation | undefined> {
    return Promise.resolve(this.pendingBySession.get(sessionKey(customerId, sessionId)));
  }

  deletePending(customerId: string, sessionId: string): Promise<void> {
    this.pendingBySession.delete(sessionKey(customerId, sessionId));
    return Promise.resolve();
  }
}

// Keyed by customer AND session: the same sessionId sent by another customer must not collide.
function sessionKey(customerId: string, sessionId: string): string {
  return JSON.stringify([customerId, sessionId]);
}
