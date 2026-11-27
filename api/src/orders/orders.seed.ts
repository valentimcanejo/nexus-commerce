import type { Order } from './order.js';

export const seedOrders: Order[] = [
  {
    id: '12345',
    customerId: 'customer-001',
    status: 'delayed',
    createdAt: '2026-11-15T10:20:00Z',
    items: [{ sku: 'SP-150', name: 'Caixa de som bluetooth', quantity: 1, unitPriceCents: 29990 }],
    totalCents: 29990,
    shipping: {
      carrier: 'Correios',
      trackingCode: 'BR555666777BR',
      estimatedDelivery: '2026-11-25',
    },
  },
  {
    id: '12346',
    customerId: 'customer-001',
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
    id: '12347',
    customerId: 'customer-001',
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
    id: '12348',
    customerId: 'customer-001',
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
    id: '54321',
    customerId: 'customer-002',
    status: 'paid',
    createdAt: '2026-11-24T11:10:00Z',
    items: [{ sku: 'MN-270', name: 'Monitor 27"', quantity: 1, unitPriceCents: 189990 }],
    totalCents: 189990,
    shipping: { carrier: 'Loggi', trackingCode: null, estimatedDelivery: '2026-12-02' },
  },
];
