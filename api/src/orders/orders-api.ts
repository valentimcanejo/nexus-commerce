import type { Order } from './order.js';

export const ORDERS_API = Symbol('ORDERS_API');

export interface OrdersApi {
  findById(orderId: string): Promise<Order | undefined>;
}

export class InMemoryOrdersApi implements OrdersApi {
  private readonly ordersById: Map<string, Order>;

  constructor(orders: Order[]) {
    this.ordersById = new Map(orders.map((order) => [order.id, order]));
  }

  findById(orderId: string): Promise<Order | undefined> {
    const order = this.ordersById.get(orderId);
    // Return a copy so callers can't mutate the backing data, like a real API response.
    return Promise.resolve(order && structuredClone(order));
  }
}

export class UnavailableOrdersApi implements OrdersApi {
  findById(): Promise<Order | undefined> {
    return Promise.reject(new Error('Simulated orders API outage'));
  }
}
