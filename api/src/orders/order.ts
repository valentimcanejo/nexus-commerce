import { z } from 'zod';

export const orderIdSchema = z.string().regex(/^ORD-\d+$/, 'Order id must look like ORD-1234');

export type OrderStatus = 'created' | 'paid' | 'shipped' | 'delivered' | 'canceled';

export interface OrderItem {
  sku: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
}

export interface Shipping {
  carrier: string;
  trackingCode: string | null;
  estimatedDelivery: string;
}

export interface Order {
  id: string;
  customerId: string;
  status: OrderStatus;
  createdAt: string;
  items: OrderItem[];
  totalCents: number;
  shipping: Shipping;
}
