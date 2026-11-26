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
