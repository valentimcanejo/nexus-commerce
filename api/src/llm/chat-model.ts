import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import type { Env } from '../config/env.js';
import { ScriptedChatModel } from './scripted-chat-model.js';

export const CHAT_MODEL = Symbol('CHAT_MODEL');

type ChatModelEnv = Pick<Env, 'LLM_PROVIDER' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>;

export function createChatModel(env: ChatModelEnv): BaseChatModel {
  if (env.LLM_PROVIDER === 'fake') {
    // Tests override this provider with their own script; an empty one fails loudly if they don't.
    return new ScriptedChatModel([]);
  }
  return new ChatOpenAI({
    apiKey: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL,
    temperature: 0,
    // The SDK default retries for a long time; a chat user is better served by a fast 503.
    maxRetries: 1,
    timeout: 30_000,
  });
}
