import { Module } from '@nestjs/common';
import { loadKnowledge } from './knowledge-loader.js';
import { KNOWLEDGE_CHUNKS, KnowledgeService } from './knowledge.service.js';

// Resolved from this module so it works from both src/ (tests, watch) and dist/ (build).
const KNOWLEDGE_DIR = new URL('../../knowledge/', import.meta.url);

@Module({
  providers: [
    KnowledgeService,
    { provide: KNOWLEDGE_CHUNKS, useFactory: () => loadKnowledge(KNOWLEDGE_DIR) },
  ],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
