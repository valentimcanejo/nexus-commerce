import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import type { BaseMessage } from '@langchain/core/messages';
import { AIMessage } from '@langchain/core/messages';
import type { ChatResult } from '@langchain/core/outputs';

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
    this.calls.push(messages);
    const step = this.steps.shift();
    if (!step) {
      return Promise.reject(new Error('ScriptedChatModel: script exhausted'));
    }
    if (step instanceof Error) {
      return Promise.reject(step);
    }
    return Promise.resolve({ generations: [{ text: step.text, message: step }] });
  }
}

// Shaped like a provider SDK error, so scripts can simulate an outage (5xx) or a permanent
// failure (401, 400) and exercise the same classification as the real model.
export function providerError(status: number, message = `Provider error ${String(status)}`): Error {
  return Object.assign(new Error(message), { status });
}
