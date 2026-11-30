import { randomUUID } from 'node:crypto';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { type BaseMessage, HumanMessage } from '@langchain/core/messages';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CancellationContext,
  CancellationsService,
} from '../cancellations/cancellations.service.js';
import { type Citation, KnowledgeService } from '../knowledge/knowledge.service.js';
import { CHAT_MODEL } from '../llm/chat-model.js';
import { OrdersService } from '../orders/orders.service.js';
import { buildAgentGraph } from './agent.graph.js';
import { createGetOrderTool } from './tools/get-order.tool.js';
import { createRequestCancellationTool } from './tools/request-cancellation.tool.js';
import { createSearchKnowledgeTool } from './tools/search-knowledge.tool.js';

// Each tool round costs two graph steps (agent + tools); this allows four rounds plus the answer.
export const MAX_GRAPH_STEPS = 10;

export interface AgentTurnInput {
  customerId: string;
  sessionId: string;
  message: string;
  history: BaseMessage[];
}

export interface AgentTurnResult {
  answer: string;
  citations: Citation[];
  newMessages: BaseMessage[];
}

@Injectable()
export class AgentService {
  constructor(
    @Inject(CHAT_MODEL) private readonly model: BaseChatModel,
    private readonly ordersService: OrdersService,
    private readonly knowledgeService: KnowledgeService,
    private readonly cancellationsService: CancellationsService,
  ) {}

  async runTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
    const context = {
      customerId: input.customerId,
      sessionId: input.sessionId,
      turnId: randomUUID(),
    };
    const graph = buildAgentGraph(this.model, this.createTools(context, input.message));
    try {
      const state = await graph.invoke(
        { messages: [...input.history, new HumanMessage(input.message)] },
        { recursionLimit: MAX_GRAPH_STEPS },
      );
      return {
        answer: state.messages.at(-1)?.text ?? '',
        citations: uniqueCitations(state.citations),
        newMessages: state.messages.slice(input.history.length),
      };
    } finally {
      await this.cancellationsService.discardUnanswered(context);
    }
  }

  // Identity and the raw user message are bound here, from the request, never from the model.
  private createTools(context: CancellationContext, message: string) {
    const { customerId } = context;
    return [
      createGetOrderTool(this.ordersService, this.cancellationsService, customerId),
      createSearchKnowledgeTool(this.knowledgeService),
      createRequestCancellationTool(this.cancellationsService, context, message),
    ];
  }
}

function uniqueCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = `${citation.source}#${citation.section}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
