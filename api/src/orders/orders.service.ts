import { Inject, Injectable } from '@nestjs/common';
import type { Order } from './order.js';
import { ORDERS_API, type OrdersApi } from './orders-api.js';
import { OrderNotFoundError, OrdersUnavailableError } from './orders.errors.js';

@Injectable()
export class OrdersService {
  constructor(@Inject(ORDERS_API) private readonly ordersApi: OrdersApi) {}

  async findForCustomer(customerId: string, orderId: string): Promise<Order> {
    const order = await this.fetchOrder(orderId);
    // Same error for "missing" and "someone else's" so callers can't probe which ids exist.
    if (order?.customerId !== customerId) throw new OrderNotFoundError(orderId);
    return order;
  }

  private async fetchOrder(orderId: string): Promise<Order | undefined> {
    try {
      return await this.ordersApi.findById(orderId);
    } catch (error) {
      throw new OrdersUnavailableError({ cause: error });
    }
  }
}
