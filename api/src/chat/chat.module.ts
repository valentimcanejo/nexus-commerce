import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import {
  CONVERSATION_STORE,
  InMemoryConversationStore,
} from '../conversations/conversation-store.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [AgentModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    { provide: CONVERSATION_STORE, useFactory: () => new InMemoryConversationStore() },
  ],
})
export class ChatModule {}
