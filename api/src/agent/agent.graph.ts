import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  type AIMessageChunk,
  SystemMessage,
  ToolMessage,
  type ToolCall,
} from '@langchain/core/messages';
import { type StructuredToolInterface, ToolInputParsingException } from '@langchain/core/tools';
import { Logger } from '@nestjs/common';
import { Annotation, END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import type { Citation } from '../knowledge/knowledge.service.js';
import { isTransientLlmError, LlmUnavailableError } from '../llm/llm.errors.js';
import { SYSTEM_PROMPT } from './system-prompt.js';
import { usageOf } from '../llm/usage.js';
import { toolErrorCode, toolFailure } from './tools/tool-result.js';
import { SEARCH_KNOWLEDGE_TOOL } from './tools/search-knowledge.tool.js';

const AgentState = Annotation.Root({
  ...MessagesAnnotation.spec,
  citations: Annotation<Citation[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
});

type AgentStateType = typeof AgentState.State;

const logger = new Logger('Agent');

// What a turn reports while it runs, for a client that shows the answer as it is written.
export type AgentEvent = { type: 'tool'; name: string } | { type: 'token'; text: string };
export type AgentEventListener = (event: AgentEvent) => void;

export function buildAgentGraph(
  model: BaseChatModel,
  tools: StructuredToolInterface[],
  onEvent: AgentEventListener = () => undefined,
) {
  if (!model.bindTools) {
    throw new Error('The chat model does not support tool calling');
  }
  const boundModel = model.bindTools(tools);
  const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));

  async function agentNode(state: AgentStateType) {
    const startedAt = performance.now();
    // System prompt first and unchanged on every call keeps the request prefix cacheable.
    try {
      const response = await streamReply(
        boundModel.stream([new SystemMessage(SYSTEM_PROMPT), ...state.messages]),
        onEvent,
      );
      logger.log('llm call', {
        durationMs: elapsedMs(startedAt),
        ...callMetrics(response),
        toolCalls: response.tool_calls?.length ?? 0,
      });
      return { messages: [response] };
    } catch (error) {
      logger.warn('llm call failed', {
        durationMs: elapsedMs(startedAt),
        error: error instanceof Error ? error.name : 'unknown',
      });
      if (isTransientLlmError(error)) throw new LlmUnavailableError({ cause: error });
      throw error;
    }
  }

  async function toolsNode(state: AgentStateType) {
    const last = state.messages.at(-1);
    const calls = last instanceof AIMessage ? (last.tool_calls ?? []) : [];
    // One at a time: tools like request_cancellation read and write the same session state, and
    // running them in parallel lets one call overwrite what another just saved.
    const messages: ToolMessage[] = [];
    for (const call of calls) {
      onEvent({ type: 'tool', name: call.name });
      const startedAt = performance.now();
      const message = await runToolCall(toolsByName, call);
      logger.log('tool call', {
        tool: call.name,
        durationMs: elapsedMs(startedAt),
        error: toolErrorCode(message.text),
      });
      messages.push(message);
    }
    return { messages, citations: messages.flatMap(citationsOf) };
  }

  return new StateGraph(AgentState)
    .addNode('agent', agentNode)
    .addNode('tools', toolsNode)
    .addEdge(START, 'agent')
    .addConditionalEdges('agent', routeAfterAgent, ['tools', END])
    .addEdge('tools', 'agent')
    .compile();
}

// Text is forwarded as it arrives, until the reply turns out to be a tool request. A client resets
// the partial answer when a tool event follows, so stray text before a tool call never sticks.
async function streamReply(
  chunks: Promise<AsyncIterable<AIMessageChunk>>,
  onEvent: AgentEventListener,
): Promise<AIMessage> {
  let reply: AIMessageChunk | undefined;
  for await (const chunk of await chunks) {
    reply = reply ? reply.concat(chunk) : chunk;
    if (chunk.text && !reply.tool_call_chunks?.length) onEvent({ type: 'token', text: chunk.text });
  }
  if (!reply) throw new Error('The model returned an empty stream');
  return toMessage(reply);
}

// The graph, the history and the provider all expect a whole message, not the last chunk type.
function toMessage(reply: AIMessageChunk): AIMessage {
  const message = new AIMessage({
    content: reply.content,
    tool_calls: reply.tool_calls ?? [],
    invalid_tool_calls: reply.invalid_tool_calls ?? [],
    response_metadata: reply.response_metadata,
    ...(reply.id ? { id: reply.id } : {}),
  });
  return Object.assign(message, { usage_metadata: usageOf(reply) });
}

function elapsedMs(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}

// Token counts come from the provider; a model that does not report them simply logs none.
function callMetrics(response: AIMessage) {
  const model: unknown = response.response_metadata.model_name;
  const usage = usageOf(response);
  return {
    model: typeof model === 'string' ? model : undefined,
    inputTokens: usage?.input_tokens,
    outputTokens: usage?.output_tokens,
  };
}

function routeAfterAgent(state: AgentStateType) {
  const last = state.messages.at(-1);
  return last instanceof AIMessage && last.tool_calls?.length ? 'tools' : END;
}

async function runToolCall(
  toolsByName: Map<string, StructuredToolInterface>,
  call: ToolCall,
): Promise<ToolMessage> {
  const tool = toolsByName.get(call.name);
  if (!tool) {
    logger.warn('tool call failed', { tool: call.name, error: 'unknown_tool' });
    return failureMessage(call, 'unknown_tool', `There is no tool named "${call.name}".`);
  }
  try {
    const result: unknown = await tool.invoke({ ...call, type: 'tool_call' });
    return result as ToolMessage;
  } catch (error) {
    // Failures go back to the model as data, so it can explain them instead of the turn crashing.
    if (error instanceof ToolInputParsingException) {
      logger.warn('tool call failed', { tool: call.name, error: 'invalid_arguments' });
      return failureMessage(
        call,
        'invalid_arguments',
        'The tool arguments do not match its schema.',
      );
    }
    // The model only gets a generic message, so the log is the only place the cause shows up.
    logger.warn('tool call failed', {
      tool: call.name,
      error: 'tool_error',
      cause: error instanceof Error ? error.message : String(error),
    });
    return failureMessage(call, 'tool_error', 'The tool failed unexpectedly.');
  }
}

function failureMessage(call: ToolCall, error: string, message: string): ToolMessage {
  return new ToolMessage({
    tool_call_id: call.id ?? '',
    name: call.name,
    content: toolFailure(error, message),
  });
}

function citationsOf(message: ToolMessage): Citation[] {
  if (message.name !== SEARCH_KNOWLEDGE_TOOL || !Array.isArray(message.artifact)) {
    return [];
  }
  return message.artifact as Citation[];
}
