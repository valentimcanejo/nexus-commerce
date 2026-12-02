import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import { AIMessage, AIMessageChunk } from '@langchain/core/messages';
import { ChatGenerationChunk, type ChatResult } from '@langchain/core/outputs';
import { usageOf } from './usage.js';

export type ScriptStep = AIMessage | Error;

export class ScriptedChatModel extends BaseChatModel {
  readonly calls: BaseMessage[][] = [];
  boundToolNames: string[] = [];
  private readonly steps: ScriptStep[];

  constructor(steps: ScriptStep[]) {
    super({});
    this.steps = [...steps];
  }

  _llmType(): string {
    return 'scripted';
  }

  // Shares state with the original so tests can inspect calls made through the bound model.
  override bindTools(tools: { name: string }[]): this {
    this.boundToolNames = tools.map((tool) => tool.name);
    return this;
  }

  _generate(messages: BaseMessage[]): Promise<ChatResult> {
    return Promise.resolve().then(() => {
      const step = this.nextStep(messages);
      return { generations: [{ text: step.text, message: step }] };
    });
  }

  // Streams a text reply word by word, like a provider would, so streaming paths can be tested.
  // A reply with tool calls arrives as one chunk.
  override async *_streamResponseChunks(
    messages: BaseMessage[],
  ): AsyncGenerator<ChatGenerationChunk> {
    const step = this.nextStep(messages);
    const pieces = step.tool_calls?.length ? [step.text] : step.text.split(/(?<= )/);
    for (const [index, text] of pieces.entries()) {
      await Promise.resolve();
      const isLast = index === pieces.length - 1;
      yield new ChatGenerationChunk({
        text,
        message: isLast ? lastChunk(step, text) : new AIMessageChunk(text),
      });
    }
  }

  private nextStep(messages: BaseMessage[]): AIMessage {
    this.calls.push(messages);
    const step = this.steps.shift();
    if (!step) throw new Error('ScriptedChatModel: script exhausted');
    if (step instanceof Error) throw step;
    return step;
  }
}

// The final chunk carries what a provider sends once: tool calls, usage and metadata.
function lastChunk(step: AIMessage, text: string): AIMessageChunk {
  const chunk = new AIMessageChunk({
    content: text,
    tool_calls: step.tool_calls ?? [],
    response_metadata: step.response_metadata,
  });
  return Object.assign(chunk, { usage_metadata: usageOf(step) });
}

// Shaped like a provider SDK error, so scripts can simulate an outage (5xx) or a permanent
// failure (401, 400) and exercise the same classification as the real model.
export function providerError(status: number, message = `Provider error ${String(status)}`): Error {
  return Object.assign(new Error(message), { status });
}
