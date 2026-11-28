import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { CHAT_MODEL, createChatModel } from './chat-model.js';

@Module({
  providers: [
    {
      provide: CHAT_MODEL,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        createChatModel({
          LLM_PROVIDER: config.get('LLM_PROVIDER', { infer: true }),
          OPENAI_API_KEY: config.get('OPENAI_API_KEY', { infer: true }),
          OPENAI_MODEL: config.get('OPENAI_MODEL', { infer: true }),
        }),
    },
  ],
  exports: [CHAT_MODEL],
})
export class LlmModule {}
