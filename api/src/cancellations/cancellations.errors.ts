export class OrderNotCancellableError extends Error {
  constructor(
    readonly orderId: string,
    readonly status: string,
  ) {
    super(`Order ${orderId} cannot be cancelled while ${status}`);
    this.name = 'OrderNotCancellableError';
  }
}

export class CancellationAlreadyRequestedError extends Error {
  constructor(readonly orderId: string) {
    super(`Cancellation for order ${orderId} was already requested`);
    this.name = 'CancellationAlreadyRequestedError';
  }
}

export class NoPendingCancellationError extends Error {
  constructor(readonly orderId: string) {
    super(`No pending cancellation for order ${orderId} awaiting confirmation`);
    this.name = 'NoPendingCancellationError';
  }
}

export class CancellationNotConfirmedError extends Error {
  constructor(readonly orderId: string) {
    super(`The customer has not explicitly confirmed cancelling order ${orderId}`);
    this.name = 'CancellationNotConfirmedError';
  }
}

export class CancellationDeclinedError extends Error {
  constructor(readonly orderId: string) {
    super(`The customer declined cancelling order ${orderId}`);
    this.name = 'CancellationDeclinedError';
  }
}
