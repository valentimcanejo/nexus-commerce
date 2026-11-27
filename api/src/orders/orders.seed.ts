import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { type Order, orderSchema } from './order.js';

// Resolved from this module so it works from both src/ (tests, watch) and dist/ (build).
const ORDERS_FILE = new URL('../../data/orders.json', import.meta.url);

export function loadOrders(file: URL | string): Order[] {
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  return z.array(orderSchema).parse(raw);
}

export const seedOrders = loadOrders(ORDERS_FILE);
