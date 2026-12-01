import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import { type StructuredToolInterface, tool } from '@langchain/core/tools';
import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { Chunk } from '../knowledge/chunker.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { LlmUnavailableError } from '../llm/llm.errors.js';
import { providerError, ScriptedChatModel } from '../llm/scripted-chat-model.js';
import { buildAgentGraph } from './agent.graph.js';
import { SYSTEM_PROMPT } from './system-prompt.js';
import { createSearchKnowledgeTool } from './tools/search-knowledge.tool.js';

const echoTool = tool(({ orderId }) => JSON.stringify({ ok: true, data: { id: orderId } }), {
  name: 'get_order',
  description: 'Test tool',
  schema: z.object({ orderId: z.string() }),
});

const brokenTool = tool(
  () => {
    throw new Error('database exploded');
  },
  { name: 'get_order', description: 'Test tool', schema: z.object({ orderId: z.string() }) },
);

const chunk: Chunk = {
  id: 'devolucoes.md#Eletrônicos',
  source: 'devolucoes.md',
  title: 'Política de Devoluções',
  section: 'Eletrônicos',
  text: 'Eletrônicos podem ser devolvidos em até 7 dias.',
};

function callTool(name: string, args: Record<string, unknown>, id = 'call-1') {
  return new AIMessage({ content: '', tool_calls: [{ id, name, args }] });
}

async function run(model: ScriptedChatModel, tools: StructuredToolInterface[] = [echoTool]) {
  const graph = buildAgentGraph(model, tools);
  return graph.invoke({ messages: [new HumanMessage('Oi')] });
}

function toolResult(model: ScriptedChatModel): unknown {
  const message = model.calls[1]?.at(-1);
  expect(message).toBeInstanceOf(ToolMessage);
  return JSON.parse((message as ToolMessage).content as string);
}

describe('buildAgentGraph', () => {
  it('answers directly when the model calls no tool, with the system prompt first', async () => {
    const model = new ScriptedChatModel([new AIMessage('Olá! Como posso ajudar?')]);

    const state = await run(model);

    expect(state.messages.at(-1)?.content).toBe('Olá! Como posso ajudar?');
    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]?.[0]).toEqual(new SystemMessage(SYSTEM_PROMPT));
    expect(model.boundToolNames).toEqual(['get_order']);
  });

  it('runs the requested tool and sends its result back to the model', async () => {
    const model = new ScriptedChatModel([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Seu pedido 12345 foi encontrado.'),
    ]);

    const state = await run(model);

    expect(toolResult(model)).toEqual({ ok: true, data: { id: '12345' } });
    expect(state.messages.at(-1)?.content).toBe('Seu pedido 12345 foi encontrado.');
  });

  it('collects citations from the search_knowledge artifact, not from the model text', async () => {
    const searchTool = createSearchKnowledgeTool(new KnowledgeService([chunk]));
    const model = new ScriptedChatModel([
      callTool('search_knowledge', { query: 'devolução eletrônicos' }),
      new AIMessage('Fonte: documento-inventado.md'),
    ]);

    const state = await run(model, [searchTool]);

    expect(state.citations).toEqual([
      { source: 'devolucoes.md', title: 'Política de Devoluções', section: 'Eletrônicos' },
    ]);
  });

  it('returns unknown_tool when the model calls a tool that does not exist', async () => {
    const model = new ScriptedChatModel([
      callTool('delete_everything', {}),
      new AIMessage('Não consegui fazer isso.'),
    ]);

    await run(model);

    expect(toolResult(model)).toMatchObject({ ok: false, error: 'unknown_tool' });
  });

  it('returns invalid_arguments when the arguments do not match the tool schema', async () => {
    const model = new ScriptedChatModel([
      callTool('get_order', { orderId: 12345 }),
      new AIMessage('Pode me informar o número do pedido?'),
    ]);

    await run(model);

    expect(toolResult(model)).toMatchObject({ ok: false, error: 'invalid_arguments' });
  });

  it('returns tool_error without leaking details when a tool throws unexpectedly', async () => {
    const model = new ScriptedChatModel([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Tive um problema ao consultar o pedido.'),
    ]);

    await run(model, [brokenTool]);

    const result = toolResult(model);
    expect(result).toMatchObject({ ok: false, error: 'tool_error' });
    expect(JSON.stringify(result)).not.toContain('database exploded');
  });

  it('logs the cause of an unexpected tool failure, which the model never sees', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const model = new ScriptedChatModel([
      callTool('get_order', { orderId: '12345' }),
      new AIMessage('Tive um problema ao consultar o pedido.'),
    ]);

    await run(model, [brokenTool]);

    expect(warn).toHaveBeenCalledWith('tool call failed', {
      tool: 'get_order',
      error: 'tool_error',
      cause: 'database exploded',
    });
    warn.mockRestore();
  });

  it('turns a provider outage into LlmUnavailableError, keeping the original as cause', async () => {
    const cause = providerError(503);
    const model = new ScriptedChatModel([cause]);

    const error: unknown = await run(model).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(LlmUnavailableError);
    expect((error as LlmUnavailableError).cause).toBe(cause);
  });

  it('lets a permanent model failure through, so it is not reported as a temporary outage', async () => {
    const cause = providerError(401);
    const model = new ScriptedChatModel([cause]);

    const error: unknown = await run(model).catch((thrown: unknown) => thrown);

    expect(error).toBe(cause);
  });
});
