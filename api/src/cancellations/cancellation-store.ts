export const CANCELLATION_STORE = Symbol('CANCELLATION_STORE');

export interface PendingCancellation {
  customerId: string;
  sessionId: string;
  turnId: string;
  orderId: string;
  expiresAt: Date;
}

export interface CancellationRecord {
  customerId: string;
  orderId: string;
  requestedAt: Date;
}

export interface CancellationStore {
  savePending(pending: PendingCancellation): Promise<void>;
  findPending(customerId: string, sessionId: string): Promise<PendingCancellation | undefined>;
  deletePending(customerId: string, sessionId: string): Promise<void>;
  saveRecord(record: CancellationRecord): Promise<void>;
  findRecord(orderId: string): Promise<CancellationRecord | undefined>;
}

export class InMemoryCancellationStore implements CancellationStore {
  private readonly pendingBySession = new Map<string, PendingCancellation>();
  private readonly recordsByOrder = new Map<string, CancellationRecord>();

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

  saveRecord(record: CancellationRecord): Promise<void> {
    this.recordsByOrder.set(record.orderId, record);
    return Promise.resolve();
  }

  findRecord(orderId: string): Promise<CancellationRecord | undefined> {
    return Promise.resolve(this.recordsByOrder.get(orderId));
  }
}

// Keyed by customer AND session: the same sessionId sent by another customer must not collide.
function sessionKey(customerId: string, sessionId: string): string {
  return JSON.stringify([customerId, sessionId]);
}
