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
// Coverage is the IDF-weighted share of the query found in a chunk, so 0.5 means "most of what is
// distinctive in the question is there", independent of the corpus. A question with half its
// meaningful terms missing is more likely off-topic than answerable.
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
