import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { ScriptedChatModel } from './scripted-chat-model.js';

describe('ScriptedChatModel', () => {
  it('returns scripted messages in order, including tool calls', async () => {
    const model = new ScriptedChatModel([
      new AIMessage({
        content: '',
        tool_calls: [{ id: 'call-1', name: 'get_order', args: { orderId: '12345' } }],
      }),
      new AIMessage('Seu pedido está atrasado.'),
    ]);

    const first = await model.invoke([new HumanMessage('status do 12345?')]);
    const second = await model.invoke([new HumanMessage('ok')]);

    expect(first.tool_calls).toEqual([
      expect.objectContaining({ id: 'call-1', name: 'get_order', args: { orderId: '12345' } }),
    ]);
    expect(second.content).toBe('Seu pedido está atrasado.');
  });

  it('records the messages received on each call', async () => {
    const model = new ScriptedChatModel([new AIMessage('oi')]);

    await model.invoke([new HumanMessage('olá')]);

    expect(model.calls).toHaveLength(1);
    expect(model.calls[0]?.[0]?.content).toBe('olá');
  });

  it('throws a scripted error to simulate the provider being down', async () => {
    const model = new ScriptedChatModel([new Error('provider unavailable')]);

    await expect(model.invoke([new HumanMessage('olá')])).rejects.toThrow('provider unavailable');
  });

  it('throws when the script is exhausted', async () => {
    const model = new ScriptedChatModel([]);

    await expect(model.invoke([new HumanMessage('olá')])).rejects.toThrow(/exhausted/);
  });

  it('records bound tool names and keeps state shared with the bound model', async () => {
    const model = new ScriptedChatModel([new AIMessage('oi')]);

    const bound = model.bindTools([{ name: 'get_order' }, { name: 'search_knowledge' }]);
    await bound.invoke([new HumanMessage('olá')]);

    expect(model.boundToolNames).toEqual(['get_order', 'search_knowledge']);
    expect(model.calls).toHaveLength(1);
  });
});
