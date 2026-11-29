import type { BaseMessage } from '@langchain/core/messages';

export const CONVERSATION_STORE = Symbol('CONVERSATION_STORE');

// The whole history is resent to the LLM on every turn, so it is capped to bound tokens and latency.
export const MAX_TURNS = 10;

export interface ConversationStore {
  loadHistory(customerId: string, sessionId: string): Promise<BaseMessage[]>;
  appendTurn(customerId: string, sessionId: string, messages: BaseMessage[]): Promise<void>;
}

export class InMemoryConversationStore implements ConversationStore {
  // Stored per turn so trimming never separates a tool call from its tool result.
  private readonly turnsBySession = new Map<string, BaseMessage[][]>();

  constructor(private readonly maxTurns = MAX_TURNS) {}

  loadHistory(customerId: string, sessionId: string): Promise<BaseMessage[]> {
    const turns = this.turnsBySession.get(sessionKey(customerId, sessionId)) ?? [];
    return Promise.resolve(turns.flat());
  }

  appendTurn(customerId: string, sessionId: string, messages: BaseMessage[]): Promise<void> {
    const key = sessionKey(customerId, sessionId);
    const turns = [...(this.turnsBySession.get(key) ?? []), [...messages]];
    this.turnsBySession.set(key, turns.slice(-this.maxTurns));
    return Promise.resolve();
  }
}

function sessionKey(customerId: string, sessionId: string): string {
  return JSON.stringify([customerId, sessionId]);
}
