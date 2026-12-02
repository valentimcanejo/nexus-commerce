import {
  type BaseMessage,
  mapChatMessagesToStoredMessages,
  mapStoredMessagesToChatMessages,
  type StoredMessage,
} from '@langchain/core/messages';
import type { RedisClientType } from 'redis';
import { type ConversationStore, MAX_TURNS } from './conversation-store.js';

export const SESSION_TTL_SECONDS = 24 * 60 * 60;

interface RedisConversationStoreOptions {
  maxTurns?: number | undefined;
  ttlSeconds?: number | undefined;
}

// One list per session, one JSON turn per item, so trimming keeps whole turns like the in-memory store.
export class RedisConversationStore implements ConversationStore {
  private readonly maxTurns: number;
  private readonly ttlSeconds: number;

  constructor(
    private readonly redis: RedisClientType,
    { maxTurns = MAX_TURNS, ttlSeconds = SESSION_TTL_SECONDS }: RedisConversationStoreOptions = {},
  ) {
    this.maxTurns = maxTurns;
    this.ttlSeconds = ttlSeconds;
  }

  async loadHistory(customerId: string, sessionId: string): Promise<BaseMessage[]> {
    const turns = await this.redis.lRange(sessionKey(customerId, sessionId), 0, -1);
    return turns.flatMap((turn) =>
      mapStoredMessagesToChatMessages(JSON.parse(turn) as StoredMessage[]),
    );
  }

  async appendTurn(customerId: string, sessionId: string, messages: BaseMessage[]): Promise<void> {
    const key = sessionKey(customerId, sessionId);
    await this.redis
      .multi()
      .rPush(key, JSON.stringify(mapChatMessagesToStoredMessages(messages)))
      .lTrim(key, -this.maxTurns, -1)
      .expire(key, this.ttlSeconds)
      .exec();
  }
}

function sessionKey(customerId: string, sessionId: string): string {
  return `conversation:${JSON.stringify([customerId, sessionId])}`;
}
