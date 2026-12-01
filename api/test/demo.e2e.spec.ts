import 'reflect-metadata';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CHAT_MODEL } from '../src/llm/chat-model.js';
import { DemoChatModel } from '../src/llm/demo-chat-model.js';

// The keyless demo mode (LLM_PROVIDER=fake) must carry the challenge scenarios end to end.
describe('demo mode (end to end)', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CHAT_MODEL)
      .useValue(new DemoChatModel())
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function send(message: string, sessionId = 'demo', auth = 'Bearer tok_ana') {
    const response = await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', auth)
      .send({ sessionId, message });
    expect(response.status).toBe(200);
    return response.body as { answer: string; citations: { source: string }[] };
  }

  it('answers a policy question citing the document', async () => {
    const reply = await send('Qual é a política de devolução de eletrônicos?', 'policy');

    expect(reply.citations[0]?.source).toBe('devolucoes.md');
    expect(reply.answer).toContain('Política de Devoluções');
  });

  it('gives the order status and keeps it for the follow-up question', async () => {
    const status = await send('Qual o status do pedido 12345?', 'order');
    const followUp = await send('E qual a previsão de entrega dele?', 'order');

    expect(status.answer).toContain('Pedido 12345: atrasado');
    expect(followUp.answer).toContain('Previsão de entrega');
  });

  it('searches the policies for a delayed order', async () => {
    const reply = await send('Meu pedido está atrasado. O que posso fazer?', 'late');

    expect(reply.citations.map((citation) => citation.source)).toContain('entregas.md');
  });

  it('cancels only after an explicit confirmation in the next message', async () => {
    const asked = await send('Quero cancelar o pedido 12347.', 'cancel');
    const hedged = await send('talvez', 'cancel');
    const confirmed = await send('sim, confirmo', 'cancel');

    expect(asked.answer).toContain('responda "sim, confirmo"');
    expect(hedged.answer).toContain('Não entendi como uma confirmação');
    expect(confirmed.answer).toContain('cancelamento do pedido 12347 foi solicitado');
  });

  it("treats another customer's order as not found", async () => {
    const reply = await send('Qual o status do pedido 54321?', 'foreign');

    expect(reply.answer).toContain('Não encontrei esse pedido');
  });

  it('says so when no policy covers the question', async () => {
    const reply = await send('Qual a política de parcelamento?', 'missing');

    expect(reply.citations).toEqual([]);
    expect(reply.answer).toContain('Não encontrei informação');
  });
});
