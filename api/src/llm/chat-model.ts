import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import type { Env } from '../config/env.js';
import { DemoChatModel } from './demo-chat-model.js';

export const CHAT_MODEL = Symbol('CHAT_MODEL');

type ChatModelEnv = Pick<Env, 'LLM_PROVIDER' | 'OPENAI_API_KEY' | 'OPENAI_MODEL'>;

export function createChatModel(env: ChatModelEnv): BaseChatModel {
  if (env.LLM_PROVIDER === 'fake') {
    return new DemoChatModel();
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
