import { ChatOpenAI } from '@langchain/openai';
import { describe, expect, it } from 'vitest';
import { createChatModel } from './chat-model.js';
import { DemoChatModel } from './demo-chat-model.js';

describe('createChatModel', () => {
  it('creates the keyless demo model for the fake provider', () => {
    const model = createChatModel({
      LLM_PROVIDER: 'fake',
      OPENAI_API_KEY: undefined,
      OPENAI_MODEL: 'gpt-4.1-mini',
    });

    expect(model).toBeInstanceOf(DemoChatModel);
  });

  it('creates an OpenAI model with the configured model name', () => {
    const model = createChatModel({
      LLM_PROVIDER: 'openai',
      OPENAI_API_KEY: 'sk-test',
      OPENAI_MODEL: 'gpt-4.1-mini',
    });

    expect(model).toBeInstanceOf(ChatOpenAI);
    expect(model).toMatchObject({ model: 'gpt-4.1-mini' });
  });
});
