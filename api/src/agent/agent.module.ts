import { Module } from '@nestjs/common';
import { CancellationsModule } from '../cancellations/cancellations.module.js';
import { KnowledgeModule } from '../knowledge/knowledge.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { AgentService } from './agent.service.js';

@Module({
  imports: [LlmModule, OrdersModule, KnowledgeModule, CancellationsModule],
  providers: [AgentService],
  exports: [AgentService],
})
export class AgentModule {}
