import 'reflect-metadata';
import type { Server } from 'node:http';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CurrentCustomer } from '../src/auth/current-customer.decorator.js';
import type { Customer } from '../src/auth/customers.js';

@Controller('probe')
class ProbeController {
  @Get()
  whoAmI(@CurrentCustomer() customer: Customer) {
    return customer;
  }
}

describe('AuthGuard', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a request without Authorization header', async () => {
    const response = await request(app.getHttpServer()).get('/probe');
    expect(response.status).toBe(401);
  });

  it('rejects a non-Bearer scheme', async () => {
    const response = await request(app.getHttpServer())
      .get('/probe')
      .set('Authorization', 'Basic tok_ana');
    expect(response.status).toBe(401);
  });

  it('rejects an unknown token', async () => {
    const response = await request(app.getHttpServer())
      .get('/probe')
      .set('Authorization', 'Bearer tok_unknown');
    expect(response.status).toBe(401);
  });

  it('resolves the customer from a valid token', async () => {
    const response = await request(app.getHttpServer())
      .get('/probe')
      .set('Authorization', 'Bearer tok_ana');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 'customer-001', name: 'Ana Souza' });
  });

  it('keeps public routes open', async () => {
    const response = await request(app.getHttpServer()).get('/health');
    expect(response.status).toBe(200);
  });
});
