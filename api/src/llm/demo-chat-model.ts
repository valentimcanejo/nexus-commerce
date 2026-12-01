import { randomUUID } from 'node:crypto';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, type BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import type { ChatResult } from '@langchain/core/outputs';

// Keyless stand-in for the LLM, so the API can be tried end to end without an OpenAI key. It
// picks tools with simple rules and answers from their results. Everything the backend
// guarantees (identity, authorization, confirmation, citations) is the same as with a real model;
// understanding free text and writing good answers is not.
export class DemoChatModel extends BaseChatModel {
  constructor() {
    super({});
  }

  _llmType(): string {
    return 'demo';
  }

  override bindTools(): this {
    return this;
  }

  _generate(messages: BaseMessage[]): Promise<ChatResult> {
    const message = nextMessage(messages);
    return Promise.resolve({ generations: [{ text: message.text, message }] });
  }
}

interface ToolOutput {
  ok: boolean;
  error?: string;
  data?: Record<string, unknown>;
}

const ORDER_ID = /\b\d{4,12}\b/;
const REFERS_TO_PREVIOUS_ORDER = /\b(dele|desse|deste|nele|nesse)\b/i;
const SHORT_REPLY = /^\s*(sim|nao|não|confirmo|talvez|ok|pode)\b/i;

function nextMessage(messages: BaseMessage[]): AIMessage {
  const turnStart = messages.findLastIndex((message) => message instanceof HumanMessage);
  const turn = messages.slice(turnStart);
  const results = turn.filter((message) => message instanceof ToolMessage);
  if (results.length > 0) {
    return new AIMessage(
      results.map((result) => describe(toolNameOf(turn, result), parse(result))).join('\n\n'),
    );
  }
  return chooseTool(messages[turnStart]?.text ?? '', messages.slice(0, turnStart));
}

function chooseTool(text: string, history: BaseMessage[]): AIMessage {
  const pendingOrder = orderAwaitingConfirmation(history);
  const explicitOrder = text.match(ORDER_ID)?.[0];
  const contextOrder = explicitOrder ?? lastOrderId(history);

  if (pendingOrder && SHORT_REPLY.test(text)) {
    return callTool('request_cancellation', { orderId: pendingOrder });
  }
  if (/cancel/i.test(text)) {
    return contextOrder
      ? callTool('request_cancellation', { orderId: contextOrder })
      : new AIMessage('Qual é o número do pedido que você quer cancelar?');
  }
  if (explicitOrder || (contextOrder && REFERS_TO_PREVIOUS_ORDER.test(text))) {
    return callTool('get_order', { orderId: contextOrder });
  }
  return callTool('search_knowledge', { query: text });
}

function callTool(name: string, args: Record<string, string | undefined>): AIMessage {
  return new AIMessage({ content: '', tool_calls: [{ id: `demo-${randomUUID()}`, name, args }] });
}

function orderAwaitingConfirmation(history: BaseMessage[]): string | undefined {
  const last = history.findLast((message) => message instanceof ToolMessage);
  if (!last || toolNameOf(history, last) !== 'request_cancellation') return undefined;
  const output = parse(last);
  const awaiting =
    output.data?.status === 'pending_confirmation' || output.error === 'confirmation_required';
  return awaiting ? argsOf(history, last)?.orderId : undefined;
}

function lastOrderId(history: BaseMessage[]): string | undefined {
  for (const message of [...history].reverse()) {
    if (message instanceof AIMessage) {
      const orderId = message.tool_calls
        ?.map((call) => call.args.orderId as unknown)
        .findLast(Boolean);
      if (typeof orderId === 'string') return orderId;
    }
    if (message instanceof HumanMessage) {
      const match = message.text.match(ORDER_ID)?.[0];
      if (match) return match;
    }
  }
  return undefined;
}

function callOf(messages: BaseMessage[], result: ToolMessage) {
  return messages
    .flatMap((message) => (message instanceof AIMessage ? (message.tool_calls ?? []) : []))
    .find((call) => call.id === result.tool_call_id);
}

function toolNameOf(messages: BaseMessage[], result: ToolMessage): string | undefined {
  return callOf(messages, result)?.name;
}

function argsOf(messages: BaseMessage[], result: ToolMessage): { orderId?: string } | undefined {
  return callOf(messages, result)?.args as { orderId?: string } | undefined;
}

function parse(result: ToolMessage): ToolOutput {
  try {
    return JSON.parse(result.text) as ToolOutput;
  } catch {
    return { ok: false, error: 'tool_error' };
  }
}

const STATUS_LABELS: Record<string, string> = {
  created: 'criado',
  paid: 'pago',
  shipped: 'enviado',
  delayed: 'atrasado',
  delivered: 'entregue',
  canceled: 'cancelado',
};

const ERROR_ANSWERS: Record<string, string> = {
  order_not_found: 'Não encontrei esse pedido na sua conta. Confira o número, por favor.',
  invalid_order_id: 'O número do pedido deve ter só dígitos, como 12345.',
  orders_unavailable:
    'O sistema de pedidos está indisponível no momento. Tente novamente em alguns instantes.',
  order_not_cancellable: 'Esse pedido não pode mais ser cancelado no status atual.',
  cancellation_already_requested: 'O cancelamento desse pedido já foi solicitado.',
  confirmation_required:
    'Não entendi como uma confirmação. Para cancelar, responda "sim, confirmo".',
  cancellation_not_requested:
    'Para abrir um cancelamento, diga explicitamente que quer cancelar o pedido.',
};

function describe(tool: string | undefined, output: ToolOutput): string {
  if (!output.ok) {
    return ERROR_ANSWERS[output.error ?? ''] ?? 'Tive um problema ao consultar essa informação.';
  }
  const data = output.data ?? {};
  if (tool === 'get_order') return describeOrder(data);
  if (tool === 'search_knowledge') return describeSearch(data);
  return describeCancellation(data);
}

function describeOrder(order: Record<string, unknown>): string {
  const status = STATUS_LABELS[String(order.status)] ?? String(order.status);
  const shipping = order.shipping as { estimatedDelivery?: string } | undefined;
  const lines = [`Pedido ${String(order.id)}: ${status}.`];
  if (shipping?.estimatedDelivery)
    lines.push(`Previsão de entrega: ${shipping.estimatedDelivery}.`);
  if (order.cancellationRequestedAt) lines.push('O cancelamento deste pedido já foi solicitado.');
  return lines.join(' ');
}

function describeSearch(data: Record<string, unknown>): string {
  const [top] = (data.results ?? []) as {
    citation: { title: string; section: string };
    content: string;
  }[];
  if (!data.found || !top) {
    return 'Não encontrei informação sobre isso nas políticas da Nexus Commerce.';
  }
  return `Segundo "${top.citation.title}" (${top.citation.section}):\n${top.content}`;
}

function describeCancellation(data: Record<string, unknown>): string {
  const orderId = String(data.orderId);
  if (data.status === 'cancellation_requested') {
    return `Pronto: o cancelamento do pedido ${orderId} foi solicitado.`;
  }
  return `Para confirmar o cancelamento do pedido ${orderId}, responda "sim, confirmo".`;
}
