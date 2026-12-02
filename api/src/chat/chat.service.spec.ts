import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { AgentService } from '../agent/agent.service.js';
import { InMemoryCancellationStore } from '../cancellations/cancellation-store.js';
import { CancellationsService } from '../cancellations/cancellations.service.js';
import { InMemoryConversationStore } from '../conversations/conversation-store.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { LlmUnavailableError } from '../llm/llm.errors.js';
import { providerError, ScriptedChatModel, type ScriptStep } from '../llm/scripted-chat-model.js';
import { InMemoryOrdersApi } from '../orders/orders-api.js';
import { seedOrders } from '../orders/orders.seed.js';
import { OrdersService } from '../orders/orders.service.js';
import { ChatService, STEP_LIMIT_ANSWER } from './chat.service.js';

const ANA = 'customer-001';

function setup(steps: ScriptStep[]) {
  const model = new ScriptedChatModel(steps);
  const orders = new OrdersService(new InMemoryOrdersApi(seedOrders));
  const cancellations = new CancellationsService(orders, new InMemoryCancellationStore());
  const agent = new AgentService(model, orders, new KnowledgeService([]), cancellations);
  const store = new InMemoryConversationStore();
  return { model, store, chat: new ChatService(agent, store) };
}

function callTool(id: string, name = 'get_order') {
  return new AIMessage({
    content: '',
    tool_calls: [{ id, name, args: { orderId: '12345' } }],
  });
}

describe('ChatService.reply', () => {
  it('answers and saves the turn in the session history', async () => {
    const { chat, store } = setup([new AIMessage('Olá!')]);

    const reply = await chat.reply({ customerId: ANA, sessionId: 's1', message: 'Oi' });

    expect(reply).toEqual({ answer: 'Olá!', citations: [] });
    expect((await store.loadHistory(ANA, 's1')).map((message) => message.text)).toEqual([
      'Oi',
      'Olá!',
    ]);
  });

  it('sends the saved history on the next turn of the same session', async () => {
    const { chat, model } = setup([new AIMessage('Atrasado.'), new AIMessage('Dia 10/12.')]);

    await chat.reply({ customerId: ANA, sessionId: 's1', message: 'Status do 12345?' });
    await chat.reply({ customerId: ANA, sessionId: 's1', message: 'E a previsão dele?' });

    expect(model.calls[1]?.slice(1).map((message) => message.text)).toEqual([
      'Status do 12345?',
      'Atrasado.',
      'E a previsão dele?',
    ]);
  });

  it('answers with a fixed message when the agent hits the step limit, and saves it', async () => {
    const steps = Array.from({ length: 20 }, (_, index) => callTool(`call-${String(index)}`));
    const { chat, store } = setup(steps);

    const reply = await chat.reply({ customerId: ANA, sessionId: 's1', message: 'Oi' });

    expect(reply).toEqual({ answer: STEP_LIMIT_ANSWER, citations: [] });
    const history = await store.loadHistory(ANA, 's1');
    expect(history[0]?.text).toBe('Oi');
    expect(history.at(-1)?.text).toBe(STEP_LIMIT_ANSWER);
    // Every saved tool call has its result, so the provider accepts the history next turn.
    const calls = history.flatMap((message) =>
      message instanceof AIMessage ? (message.tool_calls ?? []) : [],
    );
    const results = history.filter((message) => message instanceof ToolMessage);
    expect(results.map((result) => result.tool_call_id)).toEqual(calls.map((call) => call.id));
  });

  it('propagates LLM failures without saving anything to the history', async () => {
    const { chat, store } = setup([providerError(503, 'connection refused')]);

    await expect(
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'Oi' }),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(await store.loadHistory(ANA, 's1')).toEqual([]);
  });

  it('keeps a cancellation registered right before the LLM failed in the history', async () => {
    const { chat, store } = setup([
      callTool('call-1', 'request_cancellation'),
      new AIMessage('Confirma o cancelamento?'),
      callTool('call-2', 'request_cancellation'),
      providerError(503),
    ]);
    await chat.reply({ customerId: ANA, sessionId: 's1', message: 'Quero cancelar o 12345' });

    await expect(
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'sim' }),
    ).rejects.toBeInstanceOf(LlmUnavailableError);

    const lastSaved = (await store.loadHistory(ANA, 's1')).at(-1);
    expect(lastSaved).toBeInstanceOf(ToolMessage);
    expect(lastSaved?.text).toContain('cancellation_requested');
  });

  it('runs concurrent turns of the same session one after the other', async () => {
    const { chat, model } = setup([new AIMessage('Atrasado.'), new AIMessage('Dia 25/11.')]);

    await Promise.all([
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'Status do 12345?' }),
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'E a previsão dele?' }),
    ]);

    expect(model.calls[1]?.slice(1).map((message) => message.text)).toEqual([
      'Status do 12345?',
      'Atrasado.',
      'E a previsão dele?',
    ]);
  });

  it('keeps serving a session after one of its turns failed', async () => {
    const { chat } = setup([providerError(503), new AIMessage('Olá!')]);

    const results = await Promise.allSettled([
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'Oi' }),
      chat.reply({ customerId: ANA, sessionId: 's1', message: 'Oi de novo' }),
    ]);

    expect(results.map((result) => result.status)).toEqual(['rejected', 'fulfilled']);
  });
});
