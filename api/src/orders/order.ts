import { z } from 'zod';

export const orderIdSchema = z.string().regex(/^\d{1,12}$/, 'Order id must be numeric, like 12345');

export type OrderStatus = 'created' | 'paid' | 'shipped' | 'delayed' | 'delivered' | 'canceled';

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
