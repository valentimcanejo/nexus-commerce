import 'reflect-metadata';
import type { Server } from 'node:http';
import { AIMessage } from '@langchain/core/messages';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CHAT_MODEL } from '../src/llm/chat-model.js';
import {
  providerError,
  ScriptedChatModel,
  type ScriptStep,
} from '../src/llm/scripted-chat-model.js';
import { AppLogger } from '../src/logging/app-logger.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// LangChain types usage_metadata as never by default, although providers fill it at runtime.
function withUsage(message: AIMessage, inputTokens: number, outputTokens: number): AIMessage {
  const usage = {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: inputTokens + outputTokens,
  };
  return Object.assign(message, { usage_metadata: usage });
}

function callTool(name: string, args: Record<string, unknown>) {
  return new AIMessage({ content: '', tool_calls: [{ id: 'call-1', name, args }] });
}

describe('trace id and logs', () => {
  let app: INestApplication<Server> | undefined;
  let lines: Record<string, unknown>[];

  beforeEach(() => {
    lines = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      lines.push(JSON.parse(String(chunk)) as Record<string, unknown>);
      return true;
    });
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  async function startApp(steps: ScriptStep[] = []) {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CHAT_MODEL)
      .useValue(new ScriptedChatModel(steps))
      .compile();
    app = moduleRef.createNestApplication();
    app.useLogger(new AppLogger());
    await app.init();
    return app.getHttpServer();
  }

  function chat(server: Server, message: string) {
    return request(server)
      .post('/chat')
      .set('Authorization', 'Bearer tok_ana')
      .send({ sessionId: 's1', message });
  }

  function logsWith(message: string) {
    return lines.filter((line) => line.message === message);
  }

  describe('trace id', () => {
    it('generates a trace id and returns it in the response header', async () => {
      const response = await request(await startApp())
        .get('/health')
        .expect(200);

      expect(response.headers['x-trace-id']).toMatch(UUID);
    });

    it('reuses a well-formed trace id sent by the client', async () => {
      const response = await request(await startApp())
        .get('/health')
        .set('X-Trace-Id', 'client-abc.123')
        .expect(200);

      expect(response.headers['x-trace-id']).toBe('client-abc.123');
    });

    it('replaces a malformed trace id sent by the client', async () => {
      const response = await request(await startApp())
        .get('/health')
        .set('X-Trace-Id', 'bad id {"level":"error"}')
        .expect(200);

      expect(response.headers['x-trace-id']).toMatch(UUID);
    });
  });

  describe('request logs', () => {
    it('logs each request as a JSON line with trace id, status and customer', async () => {
      const response = await request(await startApp())
        .get('/orders/12345')
        .set('Authorization', 'Bearer tok_ana')
        .expect(200);

      await vi.waitFor(() => {
        expect(logsWith('request completed')).toHaveLength(1);
      });
      expect(logsWith('request completed')[0]).toMatchObject({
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
      await request(await startApp())
        .get('/orders/12345')
        .expect(401);

      await vi.waitFor(() => {
        expect(logsWith('request completed')).toHaveLength(1);
      });
      expect(logsWith('request completed')[0]).toMatchObject({ status: 401 });
      expect(logsWith('request completed')[0]).not.toHaveProperty('customerId');
    });
  });

  describe('agent logs', () => {
    it('summarizes the turn under the request trace id, without order data', async () => {
      const server = await startApp([
        callTool('get_order', { orderId: '54321' }),
        new AIMessage('Não encontrei esse pedido.'),
      ]);

      const response = await chat(server, 'Qual o status do pedido 54321?').expect(200);

      const [turn] = logsWith('turn completed');
      expect(turn).toMatchObject({
        traceId: response.headers['x-trace-id'],
        context: 'Agent',
        sessionId: 's1',
        tools: [{ tool: 'get_order', error: 'order_not_found' }],
      });
      expect(JSON.stringify(lines)).not.toContain('Não encontrei');
      expect(JSON.stringify(lines)).not.toContain('Qual o status');
    });

    it('traces each LLM call and tool call with latency and tokens, and totals them per turn', async () => {
      const server = await startApp([
        withUsage(
          new AIMessage({
            content: '',
            tool_calls: [{ id: 'call-1', name: 'get_order', args: { orderId: '12345' } }],
            response_metadata: { model_name: 'gpt-4.1-mini' },
          }),
          900,
          20,
        ),
        withUsage(new AIMessage('Seu pedido está atrasado.'), 1000, 15),
      ]);

      const response = await chat(server, 'Qual o status do pedido 12345?').expect(200);
      const traceId = response.headers['x-trace-id'];

      const llmCalls = logsWith('llm call');
      expect(llmCalls).toHaveLength(2);
      expect(llmCalls[0]).toMatchObject({
        traceId,
        model: 'gpt-4.1-mini',
        inputTokens: 900,
        outputTokens: 20,
        toolCalls: 1,
        durationMs: expect.any(Number) as unknown,
      });
      expect(logsWith('tool call')[0]).toMatchObject({
        traceId,
        tool: 'get_order',
        durationMs: expect.any(Number) as unknown,
      });
      expect(logsWith('tool call')[0]).not.toHaveProperty('error');
      expect(logsWith('turn completed')[0]).toMatchObject({
        traceId,
        llmCalls: 2,
        inputTokens: 1900,
        outputTokens: 35,
      });
    });

    it('records the latency of a failed LLM call', async () => {
      const server = await startApp([providerError(503)]);

      const response = await chat(server, 'Oi').expect(503);

      expect(logsWith('llm call failed')[0]).toMatchObject({
        level: 'warn',
        traceId: response.headers['x-trace-id'],
        error: 'Error',
        durationMs: expect.any(Number) as unknown,
      });
    });

    it('warns when the model calls a tool that does not exist', async () => {
      const server = await startApp([
        callTool('delete_everything', {}),
        new AIMessage('Não consigo fazer isso.'),
      ]);

      const response = await chat(server, 'Apague tudo.').expect(200);

      expect(logsWith('tool call failed')[0]).toMatchObject({
        level: 'warn',
        traceId: response.headers['x-trace-id'],
        tool: 'delete_everything',
        error: 'unknown_tool',
      });
    });

    it('warns with the reason when the turn fails', async () => {
      const server = await startApp([providerError(503)]);

      const response = await chat(server, 'Oi').expect(503);

      expect(logsWith('turn failed')[0]).toMatchObject({
        level: 'warn',
        traceId: response.headers['x-trace-id'],
        reason: 'LlmUnavailableError',
      });
    });

    it('records a registered cancellation for auditing', async () => {
      const server = await startApp([
        callTool('request_cancellation', { orderId: '12345' }),
        new AIMessage('Confirma o cancelamento do pedido 12345?'),
        callTool('request_cancellation', { orderId: '12345' }),
        new AIMessage('Cancelamento solicitado.'),
      ]);

      await chat(server, 'Quero cancelar o pedido 12345.').expect(200);
      expect(logsWith('cancellation registered')).toHaveLength(0);

      const response = await chat(server, 'sim').expect(200);

      expect(logsWith('cancellation registered')[0]).toMatchObject({
        traceId: response.headers['x-trace-id'],
        context: 'Cancellations',
        orderId: '12345',
        customerId: 'customer-001',
        sessionId: 's1',
      });
    });
  });
});
