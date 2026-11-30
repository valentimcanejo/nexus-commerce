import { AIMessage, ToolMessage } from '@langchain/core/messages';
import { GraphRecursionError } from '@langchain/langgraph';
import { Inject, Injectable } from '@nestjs/common';
import { AgentService, IncompleteTurnError } from '../agent/agent.service.js';
import { CONVERSATION_STORE, type ConversationStore } from '../conversations/conversation-store.js';
import type { Citation } from '../knowledge/knowledge.service.js';

export const STEP_LIMIT_ANSWER =
  'Desculpe, não consegui concluir sua solicitação. Pode reformular a pergunta?';

export interface ChatInput {
  customerId: string;
  sessionId: string;
  message: string;
}

export interface ChatReply {
  answer: string;
  citations: Citation[];
}

@Injectable()
export class ChatService {
  constructor(
    private readonly agentService: AgentService,
    @Inject(CONVERSATION_STORE) private readonly conversationStore: ConversationStore,
  ) {}

  async reply({ customerId, sessionId, message }: ChatInput): Promise<ChatReply> {
    const history = await this.conversationStore.loadHistory(customerId, sessionId);
    try {
      const turn = await this.agentService.runTurn({ customerId, sessionId, message, history });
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
