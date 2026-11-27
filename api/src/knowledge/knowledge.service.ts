import { Inject, Injectable } from '@nestjs/common';
import { Bm25Index } from './bm25.js';
import type { Chunk } from './chunker.js';

export const KNOWLEDGE_CHUNKS = Symbol('KNOWLEDGE_CHUNKS');

export interface Citation {
  source: string;
  title: string;
  section: string;
}

export interface KnowledgeResult {
  citation: Citation;
  text: string;
}

const MAX_RESULTS = 3;
// Measured on the policy docs: valid questions reach 1.0, off-topic ones stay below ~0.4.
const MIN_COVERAGE = 0.5;

@Injectable()
export class KnowledgeService {
  private readonly index: Bm25Index;

  constructor(@Inject(KNOWLEDGE_CHUNKS) chunks: Chunk[]) {
    this.index = new Bm25Index(chunks);
  }

  search(query: string): KnowledgeResult[] {
    return this.index
      .search(query, { limit: MAX_RESULTS, minCoverage: MIN_COVERAGE })
      .map(({ chunk }) => ({
        citation: { source: chunk.source, title: chunk.title, section: chunk.section },
        text: chunk.text,
      }));
  }
}
