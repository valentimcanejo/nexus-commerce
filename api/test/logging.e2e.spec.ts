import 'reflect-metadata';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AppLogger } from '../src/logging/app-logger.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('trace id and request logs', () => {
  let app: INestApplication<Server>;
  let lines: Record<string, unknown>[];

  beforeEach(async () => {
    lines = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      lines.push(JSON.parse(String(chunk)) as Record<string, unknown>);
      return true;
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useLogger(new AppLogger());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  function requestLogs() {
    return lines.filter((line) => line.message === 'request completed');
  }

  it('generates a trace id and returns it in the response header', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);

    expect(response.headers['x-trace-id']).toMatch(UUID);
  });

  it('reuses a well-formed trace id sent by the client', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('X-Trace-Id', 'client-abc.123')
      .expect(200);

    expect(response.headers['x-trace-id']).toBe('client-abc.123');
  });

  it('replaces a malformed trace id sent by the client', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .set('X-Trace-Id', 'bad id {"level":"error"}')
      .expect(200);

    expect(response.headers['x-trace-id']).toMatch(UUID);
  });

  it('logs each request as a JSON line with trace id, status and customer', async () => {
    const response = await request(app.getHttpServer())
      .get('/orders/12345')
      .set('Authorization', 'Bearer tok_ana')
      .expect(200);

    await vi.waitFor(() => {
      expect(requestLogs()).toHaveLength(1);
    });
    expect(requestLogs()[0]).toMatchObject({
      level: 'log',
      context: 'HTTP',
      traceId: response.headers['x-trace-id'],
      method: 'GET',
      path: '/orders/12345',
      status: 200,
      customerId: 'customer-001',
    });
  });

  it('logs rejected requests without a customer', async () => {
    await request(app.getHttpServer()).get('/orders/12345').expect(401);

    await vi.waitFor(() => {
      expect(requestLogs()).toHaveLength(1);
    });
    expect(requestLogs()[0]).toMatchObject({ status: 401 });
    expect(requestLogs()[0]).not.toHaveProperty('customerId');
  });
});
