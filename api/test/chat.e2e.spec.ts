import 'reflect-metadata';
import type { Server } from 'node:http';
import { AIMessage, ToolMessage } from '@langchain/core/messages';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { LLM_UNAVAILABLE_MESSAGE } from '../src/chat/chat.controller.js';
import { CHAT_MODEL } from '../src/llm/chat-model.js';
import {
  providerError,
  ScriptedChatModel,
  type ScriptStep,
} from '../src/llm/scripted-chat-model.js';

const ANA = 'Bearer tok_ana';
const BRUNO = 'Bearer tok_bruno';

function callTool(name: string, args: Record<string, unknown>, id = 'call-1') {
  return new AIMessage({ content: '', tool_calls: [{ id, name, args }] });
}

describe('POST /chat', () => {
  let app: INestApplication<Server> | undefined;

  async function startApp(steps: ScriptStep[]) {
    const model = new ScriptedChatModel(steps);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CHAT_MODEL)
      .useValue(model)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    return { server: app.getHttpServer(), model };
  }

  function chat(server: Server, body: object, auth = ANA) {
    return request(server).post('/chat').set('Authorization', auth).send(body);
  }

  function lastToolResult(model: ScriptedChatModel): unknown {
    const message = model.calls.at(-1)?.at(-1);
    expect(message).toBeInstanceOf(ToolMessage);
    return JSON.parse((message as ToolMessage).text);
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('requires a token', async () => {
    const { server } = await startApp([]);

    const response = await request(server).post('/chat').send({ sessionId: 's1', message: 'Oi' });

    expect(response.status).toBe(401);
  });

  it.each([
    { message: 'Oi' },
    { sessionId: 's1' },
    { sessionId: '  ', message: 'Oi' },
    { sessionId: 's1', message: '   ' },
  ])('rejects an invalid body %j', async (body) => {
    const { server } = await startApp([]);

    expect((await chat(server, body)).status).toBe(400);
  });

  it("answers about the customer's own order", async () => {
    const { server, model } = await startApp([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Seu pedido 12345 está atrasado.'),
    ]);

    const response = await chat(server, {
      sessionId: 's1',
      message: 'Qual o status do pedido 12345?',
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      sessionId: 's1',
      answer: 'Seu pedido 12345 está atrasado.',
      citations: [],
    });
    expect(lastToolResult(model)).toMatchObject({ ok: true, data: { status: 'delayed' } });
  });

  it('takes identity from the token and ignores a customer id sent in the body', async () => {
    const { server, model } = await startApp([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Não encontrei esse pedido na sua conta.'),
    ]);

    await chat(
      server,
      { sessionId: 's1', message: 'Status do 12345?', userId: 'customer-001' },
      BRUNO,
    );

    expect(lastToolResult(model)).toMatchObject({ ok: false, error: 'order_not_found' });
  });

  it('returns citations from the policy documents found by the search', async () => {
    const { server } = await startApp([
      callTool('search_knowledge', { query: 'devolução eletrônicos' }),
      new AIMessage('Eletrônicos têm regras próprias de devolução.'),
    ]);

    const response = await chat(server, {
      sessionId: 's1',
      message: 'Qual é a política de devolução de eletrônicos?',
    });

    expect(response.body).toMatchObject({
      citations: expect.arrayContaining([
        expect.objectContaining({ source: 'devolucoes.md', section: 'Devolução de eletrônicos' }),
      ]) as unknown,
    });
  });

  it('keeps the history per session and per customer', async () => {
    const { server, model } = await startApp([
      new AIMessage('Resposta 1'),
      new AIMessage('Resposta 2'),
      new AIMessage('Resposta 3'),
      new AIMessage('Resposta 4'),
    ]);

    await chat(server, { sessionId: 's1', message: 'Primeira' });
    await chat(server, { sessionId: 's1', message: 'Segunda' });
    await chat(server, { sessionId: 's2', message: 'Outra sessão' });
    await chat(server, { sessionId: 's1', message: 'Outro cliente' }, BRUNO);

    const texts = model.calls.map((call) => call.slice(1).map((message) => message.text));
    expect(texts[1]).toEqual(['Primeira', 'Resposta 1', 'Segunda']);
    expect(texts[2]).toEqual(['Outra sessão']);
    expect(texts[3]).toEqual(['Outro cliente']);
  });

  it('answers 503 with a fixed message when the LLM is unavailable', async () => {
    const { server } = await startApp([providerError(503, 'connection refused')]);

    const response = await chat(server, { sessionId: 's1', message: 'Oi' });

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ message: LLM_UNAVAILABLE_MESSAGE });
    expect(JSON.stringify(response.body)).not.toContain('connection refused');
  });

  it('answers 500 without details when the LLM fails permanently, e.g. an invalid API key', async () => {
    const { server } = await startApp([providerError(401, 'Incorrect API key provided')]);

    const response = await chat(server, { sessionId: 's1', message: 'Oi' });

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('API key');
  });
});
