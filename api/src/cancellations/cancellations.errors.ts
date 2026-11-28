export class OrderNotCancellableError extends Error {
  constructor(
    readonly orderId: string,
    readonly status: string,
  ) {
    super(`Order ${orderId} cannot be cancelled while ${status}`);
    this.name = 'OrderNotCancellableError';
  }
}
