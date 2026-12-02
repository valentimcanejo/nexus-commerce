import 'reflect-metadata';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ORDERS_API, UnavailableOrdersApi } from '../src/orders/orders-api.js';

const ANA = 'Bearer tok_ana';
const BRUNO = 'Bearer tok_bruno';

describe('POST /orders/:id/cancellation-request', () => {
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

  function post(server: Server, orderId: string, auth = ANA, session = 's1') {
    return request(server)
      .post(`/orders/${orderId}/cancellation-request`)
      .set('Authorization', auth)
      .set('X-Session-Id', session);
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('creates a pending request first and registers it only after explicit confirmation', async () => {
    const server = await startApp();

    const pending = await post(server, '12345');
    expect(pending.status).toBe(202);
    expect(pending.body).toMatchObject({ status: 'pending_confirmation', orderId: '12345' });

    const confirmed = await post(server, '12345').send({ confirmation: 'Sim, pode cancelar' });
    expect(confirmed.status).toBe(201);
    expect(confirmed.body).toMatchObject({ status: 'cancellation_requested', orderId: '12345' });
  });

  it('does not cancel without explicit confirmation', async () => {
    const server = await startApp();
    await post(server, '12345');

    const response = await post(server, '12345').send({ confirmation: 'talvez' });

    expect(response.status).toBe(422);
  });

  it('drops the pending request when the answer is no, so a later "sim" cancels nothing', async () => {
    const server = await startApp();
    await post(server, '12345');

    const declined = await post(server, '12345').send({ confirmation: 'não' });
    const later = await post(server, '12345').send({ confirmation: 'sim' });

    expect(declined.status).toBe(200);
    expect(declined.body).toEqual({ status: 'cancellation_declined', orderId: '12345' });
    expect(later.status).toBe(409);
  });

  it('refuses a confirmation with no pending request', async () => {
    const response = await post(await startApp(), '12345').send({ confirmation: 'sim' });

    expect(response.status).toBe(409);
  });

  it('refuses a confirmation from another session', async () => {
    const server = await startApp();
    await post(server, '12345', ANA, 's1');

    const response = await post(server, '12345', ANA, 's2').send({ confirmation: 'sim' });

    expect(response.status).toBe(409);
  });

  it("returns 404 for another customer's order without exposing it", async () => {
    const server = await startApp();
    const otherCustomer = await post(server, '12345', BRUNO);
    const missing = await post(server, '99999', BRUNO);

    expect(otherCustomer.status).toBe(404);
    expect(otherCustomer.body).toEqual(missing.body);
  });

  it('refuses an order that already shipped', async () => {
    const response = await post(await startApp(), '12346');

    expect(response.status).toBe(409);
  });

  it('refuses a second cancellation of the same order', async () => {
    const server = await startApp();
    await post(server, '12345');
    await post(server, '12345').send({ confirmation: 'sim' });

    const response = await post(server, '12345');

    expect(response.status).toBe(409);
  });

  it('requires the session header', async () => {
    const response = await request(await startApp())
      .post('/orders/12345/cancellation-request')
      .set('Authorization', ANA);

    expect(response.status).toBe(400);
  });

  it('rejects a malformed order id', async () => {
    const response = await post(await startApp(), 'abc');

    expect(response.status).toBe(400);
  });

  it('requires authentication', async () => {
    const response = await request(await startApp())
      .post('/orders/12345/cancellation-request')
      .set('X-Session-Id', 's1');

    expect(response.status).toBe(401);
  });

  it('returns 503 when the orders API is down', async () => {
    const response = await post(await startApp({ ordersApiDown: true }), '12345');

    expect(response.status).toBe(503);
  });
});
