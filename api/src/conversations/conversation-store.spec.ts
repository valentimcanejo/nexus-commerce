import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { describe, expect, it } from 'vitest';
import { InMemoryConversationStore } from './conversation-store.js';

const ANA = 'customer-001';
const BRUNO = 'customer-002';

function turn(text: string) {
  return [new HumanMessage(text), new AIMessage(`resposta: ${text}`)];
}

describe('InMemoryConversationStore', () => {
  it('starts with an empty history', async () => {
    const store = new InMemoryConversationStore();

    expect(await store.loadHistory(ANA, 's1')).toEqual([]);
  });

  it('returns the turns of a session in order', async () => {
    const store = new InMemoryConversationStore();
    await store.appendTurn(ANA, 's1', turn('um'));
    await store.appendTurn(ANA, 's1', turn('dois'));

    expect(await store.loadHistory(ANA, 's1')).toEqual([...turn('um'), ...turn('dois')]);
  });

  it('isolates history by customer and by session', async () => {
    const store = new InMemoryConversationStore();
    await store.appendTurn(ANA, 's1', turn('da Ana'));

    expect(await store.loadHistory(BRUNO, 's1')).toEqual([]);
    expect(await store.loadHistory(ANA, 's2')).toEqual([]);
  });

  it('does not mix keys whose parts would collide if simply concatenated', async () => {
    const store = new InMemoryConversationStore();
    await store.appendTurn('a:b', 'c', turn('x'));

    expect(await store.loadHistory('a', 'b:c')).toEqual([]);
  });

  it('keeps only the most recent turns, dropping whole turns', async () => {
    const store = new InMemoryConversationStore(2);
    const withTool = [
      new HumanMessage('status?'),
      new AIMessage({ content: '', tool_calls: [{ id: 'c1', name: 'get_order', args: {} }] }),
      new ToolMessage({ tool_call_id: 'c1', content: '{}' }),
      new AIMessage('atrasado'),
    ];
    await store.appendTurn(ANA, 's1', turn('um'));
    await store.appendTurn(ANA, 's1', withTool);
    await store.appendTurn(ANA, 's1', turn('três'));

    expect(await store.loadHistory(ANA, 's1')).toEqual([...withTool, ...turn('três')]);
  });

  it('is not affected by later changes to the arrays it received or returned', async () => {
    const store = new InMemoryConversationStore();
    const messages = turn('um');
    await store.appendTurn(ANA, 's1', messages);

    messages.push(new HumanMessage('intruso'));
    (await store.loadHistory(ANA, 's1')).push(new HumanMessage('intruso'));

    expect(await store.loadHistory(ANA, 's1')).toEqual(turn('um'));
  });
});
