import { z } from 'zod';

export const orderIdSchema = z.string().regex(/^\d{1,12}$/, 'Order id must be numeric, like 12345');

const orderItemSchema = z.object({
  sku: z.string(),
  name: z.string(),
  quantity: z.number().int().positive(),
  unitPriceCents: z.number().int().nonnegative(),
});

const shippingSchema = z.object({
  carrier: z.string(),
  trackingCode: z.string().nullable(),
  estimatedDelivery: z.iso.date(),
});

export const orderSchema = z.object({
  id: orderIdSchema,
  customerId: z.string(),
  status: z.enum(['created', 'paid', 'shipped', 'delayed', 'delivered', 'canceled']),
  createdAt: z.iso.datetime(),
  items: z.array(orderItemSchema).min(1),
  totalCents: z.number().int().nonnegative(),
  shipping: shippingSchema,
});

export type Order = z.infer<typeof orderSchema>;

// Delayed orders are cancellable so customers can give up on a late delivery (see cancelamentos.pdf).
const CANCELLABLE_STATUSES = new Set<Order['status']>(['created', 'paid', 'delayed']);

export function canCancel(order: Pick<Order, 'status'>): boolean {
  return CANCELLABLE_STATUSES.has(order.status);
}
