import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { createClient, type RedisClientType } from 'redis';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type ConversationStore, InMemoryConversationStore } from './conversation-store.js';
import { RedisConversationStore } from './redis-conversation-store.js';

const ANA = 'customer-001';
const BRUNO = 'customer-002';

function turn(text: string) {
  return [new HumanMessage(text), new AIMessage(`resposta: ${text}`)];
}

function describeConversationStore(createStore: (maxTurns?: number) => ConversationStore) {
  it('starts with an empty history', async () => {
    const store = createStore();

    expect(await store.loadHistory(ANA, 's1')).toEqual([]);
  });

  it('returns the turns of a session in order', async () => {
    const store = createStore();
    await store.appendTurn(ANA, 's1', turn('um'));
    await store.appendTurn(ANA, 's1', turn('dois'));

    expect(await store.loadHistory(ANA, 's1')).toEqual([...turn('um'), ...turn('dois')]);
  });

  it('isolates history by customer and by session', async () => {
    const store = createStore();
    await store.appendTurn(ANA, 's1', turn('da Ana'));

    expect(await store.loadHistory(BRUNO, 's1')).toEqual([]);
    expect(await store.loadHistory(ANA, 's2')).toEqual([]);
  });

  it('does not mix keys whose parts would collide if simply concatenated', async () => {
    const store = createStore();
    await store.appendTurn('a:b', 'c', turn('x'));

    expect(await store.loadHistory('a', 'b:c')).toEqual([]);
  });

  it('keeps only the most recent turns, dropping whole turns', async () => {
    const store = createStore(2);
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
    const store = createStore();
    const messages = turn('um');
    await store.appendTurn(ANA, 's1', messages);

    messages.push(new HumanMessage('intruso'));
    (await store.loadHistory(ANA, 's1')).push(new HumanMessage('intruso'));

    expect(await store.loadHistory(ANA, 's1')).toEqual(turn('um'));
  });
}

describe('InMemoryConversationStore', () => {
  describeConversationStore((maxTurns) => new InMemoryConversationStore(maxTurns));
});

// Flushes the database before each test, so it only runs against a Redis set aside for tests.
const redisTestUrl = process.env.REDIS_TEST_URL ?? '';

describe.skipIf(!redisTestUrl)('RedisConversationStore', () => {
  let redis: RedisClientType;

  beforeAll(async () => {
    redis = createClient({ url: redisTestUrl });
    await redis.connect();
  });

  afterAll(async () => {
    await redis.close();
  });

  beforeEach(async () => {
    await redis.flushDb();
  });

  describeConversationStore((maxTurns) => new RedisConversationStore(redis, { maxTurns }));

  it('expires an idle session', async () => {
    const store = new RedisConversationStore(redis, { ttlSeconds: 60 });
    await store.appendTurn(ANA, 's1', turn('um'));

    const keys = await redis.keys('conversation:*');
    expect(keys).toHaveLength(1);
    const ttl = await redis.ttl(keys[0] ?? '');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });
});
