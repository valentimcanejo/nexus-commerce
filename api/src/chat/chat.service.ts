import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { GraphRecursionError } from '@langchain/langgraph';
import { Inject, Injectable } from '@nestjs/common';
import { AgentService } from '../agent/agent.service.js';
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
      if (!(error instanceof GraphRecursionError)) {
        throw error;
      }
      // Saved as a plain exchange so the next turn still knows what was asked.
      await this.conversationStore.appendTurn(customerId, sessionId, [
        new HumanMessage(message),
        new AIMessage(STEP_LIMIT_ANSWER),
      ]);
      return { answer: STEP_LIMIT_ANSWER, citations: [] };
    }
  }
}
