import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, SystemMessage, ToolMessage, type ToolCall } from '@langchain/core/messages';
import { type StructuredToolInterface, ToolInputParsingException } from '@langchain/core/tools';
import { Logger } from '@nestjs/common';
import { Annotation, END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import type { Citation } from '../knowledge/knowledge.service.js';
import { isTransientLlmError, LlmUnavailableError } from '../llm/llm.errors.js';
import { SYSTEM_PROMPT } from './system-prompt.js';
import { toolFailure } from './tools/tool-result.js';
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

export function buildAgentGraph(model: BaseChatModel, tools: StructuredToolInterface[]) {
  if (!model.bindTools) {
    throw new Error('The chat model does not support tool calling');
  }
  const boundModel = model.bindTools(tools);
  const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));

  async function agentNode(state: AgentStateType) {
    // System prompt first and unchanged on every call keeps the request prefix cacheable.
    try {
      const response = await boundModel.invoke([
        new SystemMessage(SYSTEM_PROMPT),
        ...state.messages,
      ]);
      return { messages: [response] };
    } catch (error) {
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
      messages.push(await runToolCall(toolsByName, call));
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
