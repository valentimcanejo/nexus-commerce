export class OrderNotFoundError extends Error {
  constructor(orderId: string) {
    super(`Order ${orderId} not found`);
    this.name = 'OrderNotFoundError';
  }
}

export class OrdersUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super('Orders API is unavailable', options);
    this.name = 'OrdersUnavailableError';
  }
}
