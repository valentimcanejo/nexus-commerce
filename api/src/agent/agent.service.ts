import { randomUUID } from 'node:crypto';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  ToolMessage,
  type UsageMetadata,
} from '@langchain/core/messages';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CancellationContext,
  CancellationsService,
} from '../cancellations/cancellations.service.js';
import { type Citation, KnowledgeService } from '../knowledge/knowledge.service.js';
import { CHAT_MODEL } from '../llm/chat-model.js';
import { OrdersService } from '../orders/orders.service.js';
import { type AgentEventListener, buildAgentGraph } from './agent.graph.js';
import { createGetOrderTool } from './tools/get-order.tool.js';
import { createRequestCancellationTool } from './tools/request-cancellation.tool.js';
import { createSearchKnowledgeTool } from './tools/search-knowledge.tool.js';
import { toolErrorCode } from './tools/tool-result.js';
import { usageOf } from '../llm/usage.js';

// Each tool round costs two graph steps (agent + tools); this allows four rounds plus the answer.
export const MAX_GRAPH_STEPS = 10;

export interface AgentTurnInput {
  customerId: string;
  sessionId: string;
  message: string;
  history: BaseMessage[];
  onEvent?: AgentEventListener;
}

export interface AgentTurnResult {
  answer: string;
  citations: Citation[];
  newMessages: BaseMessage[];
}

// Carries what the turn completed before failing: tools may already have changed something
// (a registered cancellation), and the next turn needs to know about it.
export class IncompleteTurnError extends Error {
  constructor(
    readonly completedMessages: BaseMessage[],
    options: ErrorOptions,
  ) {
    super('The agent turn did not finish', options);
    this.name = 'IncompleteTurnError';
  }
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger('Agent');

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
    const graph = buildAgentGraph(
      this.model,
      this.createTools(context, input.message),
      input.onEvent,
    );
    let messages = [...input.history, new HumanMessage(input.message)];
    let citations: Citation[] = [];
    const startedAt = performance.now();
    const summary = () => ({
      sessionId: input.sessionId,
      durationMs: Math.round(performance.now() - startedAt),
      tools: toolOutcomes(messages.slice(input.history.length)),
      ...llmTotals(messages.slice(input.history.length)),
    });
    try {
      // Streamed step by step so the state reached before a failure is not lost.
      const steps = await graph.stream(
        { messages },
        { recursionLimit: MAX_GRAPH_STEPS, streamMode: 'values' },
      );
      for await (const state of steps) {
        ({ messages, citations } = state);
      }
      this.logger.log('turn completed', summary());
      return {
        answer: messages.at(-1)?.text ?? '',
        citations: uniqueCitations(citations),
        newMessages: messages.slice(input.history.length),
      };
    } catch (error) {
      this.logger.warn('turn failed', {
        ...summary(),
        reason: error instanceof Error ? error.name : 'unknown',
      });
      const completed = withoutUnansweredToolCalls(messages.slice(input.history.length));
      throw new IncompleteTurnError(completed, { cause: error });
    } finally {
      await this.discardUnanswered(context, input.message);
    }
  }

  // A failure here must not replace the turn's own result (an answer, or a 503 from the model).
  private async discardUnanswered(context: CancellationContext, message: string) {
    try {
      await this.cancellationsService.discardUnanswered(context, message);
    } catch (error) {
      this.logger.error('could not discard unanswered cancellation', {
        sessionId: context.sessionId,
        error: error instanceof Error ? error.message : String(error),
      });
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

function llmTotals(messages: BaseMessage[]) {
  const replies = messages.filter((message) => message instanceof AIMessage);
  const sum = (count: (usage: UsageMetadata) => number) =>
    replies.reduce((total, reply) => {
      const usage = usageOf(reply);
      return total + (usage ? count(usage) : 0);
    }, 0);
  return {
    llmCalls: replies.length,
    inputTokens: sum((usage) => usage.input_tokens),
    outputTokens: sum((usage) => usage.output_tokens),
  };
}

// Only the tool name and the error code: results carry order data that does not belong in logs.
function toolOutcomes(messages: BaseMessage[]) {
  return messages
    .filter((message) => message instanceof ToolMessage)
    .map((message) => ({ tool: message.name, error: toolErrorCode(message.text) }));
}

// A model message asking for tools must be followed by their results, or the provider rejects
// the history on the next turn.
function withoutUnansweredToolCalls(messages: BaseMessage[]): BaseMessage[] {
  const last = messages.at(-1);
  const unanswered = last instanceof AIMessage && (last.tool_calls?.length ?? 0) > 0;
  return unanswered ? messages.slice(0, -1) : messages;
}
