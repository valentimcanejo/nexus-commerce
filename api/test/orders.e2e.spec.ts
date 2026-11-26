import 'reflect-metadata';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ORDERS_API, UnavailableOrdersApi } from '../src/orders/orders-api.js';

const ANA = 'Bearer tok_ana';

describe('GET /orders/:id', () => {
  let app: INestApplication<Server> | undefined;

  async function startApp(options: { ordersApiDown?: boolean } = {}) {
    const builder = Test.createTestingModule({ imports: [AppModule] });
    if (options.ordersApiDown) {
      builder.overrideProvider(ORDERS_API).useValue(new UnavailableOrdersApi());
    }
    app = (await builder.compile()).createNestApplication();
    await app.init();
    return app.getHttpServer();
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("returns the customer's own order", async () => {
    const response = await request(await startApp())
      .get('/orders/ORD-1001')
      .set('Authorization', ANA);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: 'ORD-1001', status: 'shipped' });
  });

  it("returns the same 404 for another customer's order and a missing one", async () => {
    const server = await startApp();
    const otherCustomer = await request(server).get('/orders/ORD-2001').set('Authorization', ANA);
    const missing = await request(server).get('/orders/ORD-9999').set('Authorization', ANA);

    expect(otherCustomer.status).toBe(404);
    expect(otherCustomer.body).toEqual(missing.body);
  });

  it('rejects a malformed order id', async () => {
    const response = await request(await startApp())
      .get('/orders/not-an-id')
      .set('Authorization', ANA);

    expect(response.status).toBe(400);
  });

  it('requires authentication', async () => {
    const response = await request(await startApp()).get('/orders/ORD-1001');
    expect(response.status).toBe(401);
  });

  it('returns 503 when the orders API is down', async () => {
    const response = await request(await startApp({ ordersApiDown: true }))
      .get('/orders/ORD-1001')
      .set('Authorization', ANA);

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ message: 'Orders service is unavailable' });
  });
});
