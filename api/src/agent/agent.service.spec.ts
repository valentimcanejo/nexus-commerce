import { AIMessage, type BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { GraphRecursionError } from '@langchain/langgraph';
import { describe, expect, it, vi } from 'vitest';
import { InMemoryCancellationStore } from '../cancellations/cancellation-store.js';
import { CancellationsService } from '../cancellations/cancellations.service.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { LlmUnavailableError } from '../llm/llm.errors.js';
import { providerError, ScriptedChatModel, type ScriptStep } from '../llm/scripted-chat-model.js';
import { InMemoryOrdersApi } from '../orders/orders-api.js';
import { seedOrders } from '../orders/orders.seed.js';
import { OrdersService } from '../orders/orders.service.js';
import type { AgentEvent } from './agent.graph.js';
import { AgentService, IncompleteTurnError } from './agent.service.js';

const ANA = 'customer-001';
const BRUNO = 'customer-002';

const knowledge = new KnowledgeService([
  {
    id: 'devolucoes.md#Eletrônicos',
    source: 'devolucoes.md',
    title: 'Política de Devoluções',
    section: 'Eletrônicos',
    text: 'Eletrônicos podem ser devolvidos em até 7 dias.',
  },
]);

function setup(steps: ScriptStep[]) {
  const model = new ScriptedChatModel(steps);
  const orders = new OrdersService(new InMemoryOrdersApi(seedOrders));
  const store = new InMemoryCancellationStore();
  const cancellations = new CancellationsService(orders, store);
  const agent = new AgentService(model, orders, knowledge, cancellations);
  return { model, agent, store };
}

function callTool(name: string, args: Record<string, unknown>, id = 'call-1') {
  return new AIMessage({ content: '', tool_calls: [{ id, name, args }] });
}

function toolResults(messages: BaseMessage[]): Record<string, unknown>[] {
  return messages
    .filter((message) => message instanceof ToolMessage)
    .map((message) => JSON.parse(message.text) as Record<string, unknown>);
}

describe('AgentService.runTurn', () => {
  it('answers with the order of the authenticated customer and returns the new messages', async () => {
    const { agent } = setup([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Seu pedido 12345 está atrasado.'),
    ]);

    const result = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'Qual o status do pedido 12345?',
      history: [],
    });

    expect(result.answer).toBe('Seu pedido 12345 está atrasado.');
    expect(result.newMessages).toHaveLength(4);
    expect(result.newMessages[0]).toBeInstanceOf(HumanMessage);
    expect(toolResults(result.newMessages)[0]).toMatchObject({
      ok: true,
      data: { id: '12345', status: 'delayed' },
    });
  });

  it("binds the tools to the request's customer, so another customer's order is not found", async () => {
    const { agent } = setup([
      callTool('get_order', { orderId: '12345', customerId: ANA }),
      new AIMessage('Não encontrei esse pedido na sua conta.'),
    ]);

    const result = await agent.runTurn({
      customerId: BRUNO,
      sessionId: 's1',
      message: 'Qual o status do pedido 12345?',
      history: [],
    });

    expect(toolResults(result.newMessages)[0]).toMatchObject({
      ok: false,
      error: 'order_not_found',
    });
  });

  it('sends the previous history to the model and returns only the messages of this turn', async () => {
    const history = [
      new HumanMessage('Qual o status do pedido 12345?'),
      new AIMessage('Atrasado.'),
    ];
    const { model, agent } = setup([new AIMessage('A previsão é 10/12.')]);

    const result = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'E qual a previsão de entrega dele?',
      history,
    });

    expect(model.calls[0]?.slice(1, 3)).toEqual(history);
    expect(result.newMessages.map((message) => message.text)).toEqual([
      'E qual a previsão de entrega dele?',
      'A previsão é 10/12.',
    ]);
  });

  it('returns each cited document section once', async () => {
    const { agent } = setup([
      callTool('search_knowledge', { query: 'devolução eletrônicos' }, 'call-1'),
      callTool('search_knowledge', { query: 'eletrônicos devolução' }, 'call-2'),
      new AIMessage('Eletrônicos podem ser devolvidos em até 7 dias.'),
    ]);

    const result = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'Qual é a política de devolução de eletrônicos?',
      history: [],
    });

    expect(result.citations).toEqual([
      { source: 'devolucoes.md', title: 'Política de Devoluções', section: 'Eletrônicos' },
    ]);
  });

  it('registers a cancellation only on a later turn with an explicit confirmation', async () => {
    const { agent } = setup([
      callTool('request_cancellation', { orderId: '12345' }, 'call-1'),
      callTool('request_cancellation', { orderId: '12345' }, 'call-2'),
      new AIMessage('Confirma o cancelamento?'),
      callTool('request_cancellation', { orderId: '12345' }, 'call-3'),
      new AIMessage('Cancelamento registrado.'),
    ]);

    const first = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'Sim, quero cancelar o pedido 12345.',
      history: [],
    });
    const second = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'sim',
      history: first.newMessages,
    });

    expect(toolResults(first.newMessages).map((result) => result.data)).not.toContainEqual(
      expect.objectContaining({ status: 'cancellation_requested' }),
    );
    expect(toolResults(second.newMessages)[0]).toMatchObject({
      ok: true,
      data: { status: 'cancellation_requested' },
    });
  });

  it('does not accept a confirmation given turns after the cancellation was asked', async () => {
    const { agent } = setup([
      callTool('request_cancellation', { orderId: '12345' }, 'call-1'),
      new AIMessage('Confirma o cancelamento?'),
      new AIMessage('Eletrônicos podem ser devolvidos em até 7 dias. Quer saber mais?'),
      callTool('request_cancellation', { orderId: '12345' }, 'call-2'),
      new AIMessage('Confirma o cancelamento?'),
    ]);
    const turn = (message: string, history: BaseMessage[]) =>
      agent.runTurn({ customerId: ANA, sessionId: 's1', message, history });

    const first = await turn('Quero cancelar o pedido 12345.', []);
    const second = await turn('Qual a política de devolução?', first.newMessages);
    const third = await turn('sim, pode cancelar', [...first.newMessages, ...second.newMessages]);

    expect(toolResults(third.newMessages)[0]).toMatchObject({
      ok: true,
      data: { status: 'pending_confirmation' },
    });
  });

  it('runs tool calls of one step in order, so cancellations do not overwrite each other', async () => {
    const { agent, store } = setup([
      callTool('request_cancellation', { orderId: '12345' }, 'call-1'),
      new AIMessage('Confirma o cancelamento do 12345?'),
      new AIMessage({
        content: '',
        tool_calls: [
          { id: 'call-2', name: 'request_cancellation', args: { orderId: '12345' } },
          { id: 'call-3', name: 'request_cancellation', args: { orderId: '12347' } },
        ],
      }),
      new AIMessage('12345 cancelado. Confirma o cancelamento do 12347?'),
    ]);
    // A real store does I/O; a slow delete is what let a parallel call lose its pending request.
    const deletePending = store.deletePending.bind(store);
    store.deletePending = async (customerId, sessionId) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await deletePending(customerId, sessionId);
    };
    const turn = (message: string, history: BaseMessage[]) =>
      agent.runTurn({ customerId: ANA, sessionId: 's1', message, history });

    const first = await turn('Quero cancelar o pedido 12345.', []);
    await turn('sim, pode cancelar', first.newMessages);

    expect(await store.findRecord('12345')).toBeDefined();
    expect(await store.findPending(ANA, 's1')).toMatchObject({ orderId: '12347' });
  });

  it('stops a model that keeps calling tools instead of looping forever', async () => {
    const steps = Array.from({ length: 20 }, (_, index) =>
      callTool('get_order', { orderId: '12345' }, `call-${String(index)}`),
    );
    const { agent } = setup(steps);

    const error: unknown = await agent
      .runTurn({ customerId: ANA, sessionId: 's1', message: 'Oi', history: [] })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(IncompleteTurnError);
    expect((error as IncompleteTurnError).cause).toBeInstanceOf(GraphRecursionError);
    const last = (error as IncompleteTurnError).completedMessages.at(-1);
    expect(last).toBeInstanceOf(ToolMessage);
  });

  it('reports a model failure with what the turn completed before it', async () => {
    const { agent } = setup([callTool('get_order', { orderId: '12345' }), providerError(503)]);

    const error: unknown = await agent
      .runTurn({ customerId: ANA, sessionId: 's1', message: 'Status do 12345?', history: [] })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(IncompleteTurnError);
    expect((error as IncompleteTurnError).cause).toBeInstanceOf(LlmUnavailableError);
    expect(toolResults((error as IncompleteTurnError).completedMessages)[0]).toMatchObject({
      ok: true,
      data: { id: '12345' },
    });
  });

  it('keeps the turn result when cleaning up the pending cancellation fails', async () => {
    const { agent, store } = setup([new AIMessage('Olá!')]);
    vi.spyOn(store, 'findPending').mockRejectedValue(new Error('store down'));

    const turn = await agent.runTurn({
      customerId: ANA,
      sessionId: 's1',
      message: 'Oi',
      history: [],
    });

    expect(turn.answer).toBe('Olá!');
  });

  it('keeps the model outage as the error when the cleanup also fails', async () => {
    const { agent, store } = setup([providerError(503)]);
    vi.spyOn(store, 'findPending').mockRejectedValue(new Error('store down'));

    const error = await agent
      .runTurn({ customerId: ANA, sessionId: 's1', message: 'Oi', history: [] })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(IncompleteTurnError);
    expect((error as IncompleteTurnError).cause).toBeInstanceOf(LlmUnavailableError);
  });

  describe('events while the turn runs', () => {
    async function eventsOf(steps: ScriptStep[], message = 'Qual o status do pedido 12345?') {
      const { agent } = setup(steps);
      const events: AgentEvent[] = [];
      const turn = await agent.runTurn({
        customerId: ANA,
        sessionId: 's1',
        message,
        history: [],
        onEvent: (event) => events.push(event),
      });
      return { turn, events };
    }

    function tokensAfterLastTool(events: AgentEvent[]): string {
      const lastTool = events.findLastIndex((event) => event.type === 'tool');
      return events
        .slice(lastTool + 1)
        .map((event) => (event.type === 'token' ? event.text : ''))
        .join('');
    }

    it('streams the answer piece by piece, adding up to the final answer', async () => {
      const { turn, events } = await eventsOf([new AIMessage('Olá! Como posso ajudar?')]);

      expect(events.length).toBeGreaterThan(1);
      expect(events.every((event) => event.type === 'token')).toBe(true);
      expect(tokensAfterLastTool(events)).toBe(turn.answer);
    });

    it('announces each tool before streaming the answer that uses it', async () => {
      const { turn, events } = await eventsOf([
        callTool('get_order', { orderId: '12345' }),
        new AIMessage('Seu pedido 12345 está atrasado.'),
      ]);

      expect(events[0]).toEqual({ type: 'tool', name: 'get_order' });
      expect(tokensAfterLastTool(events)).toBe(turn.answer);
    });

    it('lets text written before a tool call be discarded by the tool event that follows', async () => {
      const { turn, events } = await eventsOf([
        new AIMessage({
          content: 'Vou consultar.',
          tool_calls: [{ id: 'call-1', name: 'get_order', args: { orderId: '12345' } }],
        }),
        new AIMessage('Seu pedido 12345 está atrasado.'),
      ]);

      expect(events.map((event) => event.type)).toContain('tool');
      expect(tokensAfterLastTool(events)).toBe('Seu pedido 12345 está atrasado.');
      expect(turn.answer).toBe('Seu pedido 12345 está atrasado.');
    });

    it('keeps tool calls and token usage intact when the reply is streamed', async () => {
      const reply = Object.assign(new AIMessage('Olá!'), {
        usage_metadata: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
      });
      const { turn } = await eventsOf([callTool('get_order', { orderId: '12345' }), reply]);

      const [request, , answer] = turn.newMessages.slice(1);
      expect(request).toBeInstanceOf(AIMessage);
      expect((request as AIMessage).tool_calls?.[0]).toMatchObject({ name: 'get_order' });
      expect(answer).toBeInstanceOf(AIMessage);
      expect(answer).toMatchObject({ usage_metadata: { input_tokens: 10, output_tokens: 2 } });
    });
  });
});
