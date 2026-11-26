import type { Order } from './order.js';

export const seedOrders: Order[] = [
  {
    id: 'ORD-1001',
    customerId: 'cust_001',
    status: 'shipped',
    createdAt: '2026-11-18T14:05:00Z',
    items: [{ sku: 'KB-200', name: 'Teclado mecânico', quantity: 1, unitPriceCents: 34990 }],
    totalCents: 34990,
    shipping: {
      carrier: 'Correios',
      trackingCode: 'BR123456789BR',
      estimatedDelivery: '2026-11-28',
    },
  },
  {
    id: 'ORD-1002',
    customerId: 'cust_001',
    status: 'paid',
    createdAt: '2026-11-25T09:30:00Z',
    items: [
      { sku: 'MS-010', name: 'Mouse sem fio', quantity: 1, unitPriceCents: 12990 },
      { sku: 'PD-005', name: 'Mousepad', quantity: 2, unitPriceCents: 4990 },
    ],
    totalCents: 22970,
    shipping: { carrier: 'Loggi', trackingCode: null, estimatedDelivery: '2026-12-03' },
  },
  {
    id: 'ORD-1003',
    customerId: 'cust_001',
    status: 'delivered',
    createdAt: '2026-10-30T18:45:00Z',
    items: [{ sku: 'HD-300', name: 'Headset', quantity: 1, unitPriceCents: 29990 }],
    totalCents: 29990,
    shipping: {
      carrier: 'Correios',
      trackingCode: 'BR987654321BR',
      estimatedDelivery: '2026-11-06',
    },
  },
  {
    id: 'ORD-2001',
    customerId: 'cust_002',
    status: 'paid',
    createdAt: '2026-11-24T11:10:00Z',
    items: [{ sku: 'MN-270', name: 'Monitor 27"', quantity: 1, unitPriceCents: 189990 }],
    totalCents: 189990,
    shipping: { carrier: 'Jadlog', trackingCode: null, estimatedDelivery: '2026-12-02' },
  },
];
