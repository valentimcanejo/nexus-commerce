import 'reflect-metadata';
import type { Server } from 'node:http';
import { AIMessage } from '@langchain/core/messages';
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

interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

function callTool(name: string, args: Record<string, unknown>) {
  return new AIMessage({ content: '', tool_calls: [{ id: 'call-1', name, args }] });
}

function parseEvents(body: string): StreamEvent[] {
  return body
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const fields = Object.fromEntries(
        block.split('\n').map((line) => {
          const separator = line.indexOf(': ');
          return [line.slice(0, separator), line.slice(separator + 2)];
        }),
      ) as { event: string; data: string };
      return { event: fields.event, data: JSON.parse(fields.data) as Record<string, unknown> };
    });
}

function answerFromTokens(events: StreamEvent[]): string {
  const lastTool = events.findLastIndex(({ event }) => event === 'tool');
  return events
    .slice(lastTool + 1)
    .filter(({ event }) => event === 'token')
    .map(({ data }) => String(data.text))
    .join('');
}

describe('POST /chat/stream', () => {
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

  async function stream(server: Server, body: object) {
    const response = await request(server)
      .post('/chat/stream')
      .set('Authorization', ANA)
      .send(body)
      .buffer(true)
      .parse((res, done) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (text += chunk));
        res.on('end', () => {
          done(null, text);
        });
      });
    return { response, events: parseEvents(response.body as string) };
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('requires a token, before opening the stream', async () => {
    const { server } = await startApp([]);

    const response = await request(server)
      .post('/chat/stream')
      .send({ sessionId: 's1', message: 'Oi' });

    expect(response.status).toBe(401);
  });

  it('rejects an invalid body with a plain 400', async () => {
    const { server } = await startApp([]);

    const response = await request(server)
      .post('/chat/stream')
      .set('Authorization', ANA)
      .send({ sessionId: 's1' });

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('streams the tools used, the answer as it is written, and the final reply', async () => {
    const { server } = await startApp([
      callTool('search_knowledge', { query: 'devolução eletrônicos' }),
      new AIMessage('Eletrônicos têm regras próprias de devolução.'),
    ]);

    const { response, events } = await stream(server, {
      sessionId: 's1',
      message: 'Qual é a política de devolução de eletrônicos?',
    });

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.headers['x-trace-id']).toBeTruthy();
    expect(events[0]).toEqual({ event: 'tool', data: { name: 'search_knowledge' } });
    expect(events.filter(({ event }) => event === 'token').length).toBeGreaterThan(1);
    expect(answerFromTokens(events)).toBe('Eletrônicos têm regras próprias de devolução.');
    expect(events.at(-1)).toMatchObject({
      event: 'done',
      data: {
        sessionId: 's1',
        answer: 'Eletrônicos têm regras próprias de devolução.',
        citations: expect.arrayContaining([
          expect.objectContaining({ source: 'devolucoes.md', section: 'Devolução de eletrônicos' }),
        ]) as unknown,
      },
    });
  });

  it('shares the session history with POST /chat', async () => {
    const { server, model } = await startApp([
      new AIMessage('Seu pedido 12345 está atrasado.'),
      new AIMessage('A nova previsão é 10/12.'),
    ]);

    await stream(server, { sessionId: 's1', message: 'Status do 12345?' });
    await request(server)
      .post('/chat')
      .set('Authorization', ANA)
      .send({ sessionId: 's1', message: 'E a previsão dele?' });

    expect(model.calls[1]?.slice(1).map((message) => message.text)).toEqual([
      'Status do 12345?',
      'Seu pedido 12345 está atrasado.',
      'E a previsão dele?',
    ]);
  });

  it('ends with an error event carrying the fixed message when the LLM is unavailable', async () => {
    const { server } = await startApp([providerError(503, 'connection refused')]);

    const { response, events } = await stream(server, { sessionId: 's1', message: 'Oi' });

    expect(response.status).toBe(200);
    expect(events).toEqual([
      { event: 'error', data: { statusCode: 503, message: LLM_UNAVAILABLE_MESSAGE } },
    ]);
  });

  it('ends with a generic error event, without details, on a permanent failure', async () => {
    const { server } = await startApp([providerError(401, 'Incorrect API key provided')]);

    const { response, events } = await stream(server, { sessionId: 's1', message: 'Oi' });

    expect(events).toEqual([
      { event: 'error', data: { statusCode: 500, message: 'Internal server error' } },
    ]);
    expect(response.body).not.toContain('API key');
  });
});
