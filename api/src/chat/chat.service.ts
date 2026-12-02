import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { GraphRecursionError } from '@langchain/langgraph';
import { Inject, Injectable } from '@nestjs/common';
import type { AgentEventListener } from '../agent/agent.graph.js';
import { AgentService, IncompleteTurnError } from '../agent/agent.service.js';
import { CONVERSATION_STORE, type ConversationStore } from '../conversations/conversation-store.js';
import type { Citation } from '../knowledge/knowledge.service.js';

export const STEP_LIMIT_ANSWER =
  'Desculpe, não consegui concluir sua solicitação. Pode reformular a pergunta?';

export interface ChatInput {
  customerId: string;
  sessionId: string;
  message: string;
  onEvent?: AgentEventListener;
}

export interface ChatReply {
  answer: string;
  citations: Citation[];
}

@Injectable()
export class ChatService {
  // Turns of one session run one at a time: each needs the history and the pending cancellation
  // left by the previous one. Kept per process; several instances would need a shared lock.
  private readonly sessionQueues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly agentService: AgentService,
    @Inject(CONVERSATION_STORE) private readonly conversationStore: ConversationStore,
  ) {}

  reply(input: ChatInput): Promise<ChatReply> {
    return this.inSessionOrder(input, () => this.runTurn(input));
  }

  private async inSessionOrder<T>(
    { customerId, sessionId }: ChatInput,
    task: () => Promise<T>,
  ): Promise<T> {
    const key = JSON.stringify([customerId, sessionId]);
    const previous = this.sessionQueues.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(task);
    this.sessionQueues.set(key, current);
    try {
      return await current;
    } finally {
      if (this.sessionQueues.get(key) === current) this.sessionQueues.delete(key);
    }
  }

  private async runTurn(input: ChatInput): Promise<ChatReply> {
    const { customerId, sessionId } = input;
    const history = await this.conversationStore.loadHistory(customerId, sessionId);
    try {
      const turn = await this.agentService.runTurn({ ...input, history });
      await this.conversationStore.appendTurn(customerId, sessionId, turn.newMessages);
      return { answer: turn.answer, citations: turn.citations };
    } catch (error) {
      if (!(error instanceof IncompleteTurnError)) throw error;
      return this.recover(customerId, sessionId, error);
    }
  }

  private async recover(
    customerId: string,
    sessionId: string,
    error: IncompleteTurnError,
  ): Promise<ChatReply> {
    const { completedMessages } = error;
    if (error.cause instanceof GraphRecursionError) {
      await this.conversationStore.appendTurn(customerId, sessionId, [
        ...completedMessages,
        new AIMessage(STEP_LIMIT_ANSWER),
      ]);
      return { answer: STEP_LIMIT_ANSWER, citations: [] };
    }
    // Without tool results there is nothing worth keeping; with them, a tool may have acted.
    if (completedMessages.some((completed) => completed instanceof ToolMessage)) {
      await this.conversationStore.appendTurn(customerId, sessionId, completedMessages);
    }
    throw error.cause;
  }
}
