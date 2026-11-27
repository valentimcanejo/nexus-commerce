import type { Chunk } from './chunker.js';
import { tokenize } from './tokenize.js';

export interface SearchHit {
  chunk: Chunk;
  score: number;
  coverage: number;
}

export interface SearchOptions {
  limit: number;
  minCoverage: number;
}

interface IndexedChunk {
  chunk: Chunk;
  termFrequencies: Map<string, number>;
  length: number;
}

const K1 = 1.2;
const B = 0.75;

export class Bm25Index {
  private readonly docs: IndexedChunk[];
  private readonly docFrequencies = new Map<string, number>();
  private readonly avgLength: number;

  constructor(chunks: Chunk[]) {
    this.docs = chunks.map((chunk) => indexChunk(chunk));
    for (const doc of this.docs) {
      for (const term of doc.termFrequencies.keys()) {
        this.docFrequencies.set(term, (this.docFrequencies.get(term) ?? 0) + 1);
      }
    }
    const totalLength = this.docs.reduce((sum, doc) => sum + doc.length, 0);
    this.avgLength = this.docs.length > 0 ? totalLength / this.docs.length : 0;
  }

  search(query: string, { limit, minCoverage }: SearchOptions): SearchHit[] {
    const terms = [...new Set(tokenize(query))];
    const queryWeight = terms.reduce((sum, term) => sum + this.idf(term), 0);
    if (queryWeight === 0) return [];

    return this.docs
      .map((doc) => this.scoreDoc(doc, terms, queryWeight))
      .filter((hit) => hit.score > 0 && hit.coverage >= minCoverage)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  // Coverage is the IDF-weighted share of query terms the chunk contains. Unlike the raw
  // BM25 score it is comparable across queries, so it can back a fixed relevance threshold:
  // a query whose distinctive terms appear nowhere ("parcelamento") scores near zero even if
  // common words ("política") match everywhere.
  private scoreDoc(doc: IndexedChunk, terms: string[], queryWeight: number): SearchHit {
    let score = 0;
    let matchedWeight = 0;
    for (const term of terms) {
      const frequency = doc.termFrequencies.get(term) ?? 0;
      if (frequency === 0) continue;
      const idf = this.idf(term);
      const norm = K1 * (1 - B + (B * doc.length) / this.avgLength);
      score += (idf * frequency * (K1 + 1)) / (frequency + norm);
      matchedWeight += idf;
    }
    return { chunk: doc.chunk, score, coverage: matchedWeight / queryWeight };
  }

  private idf(term: string): number {
    const docFrequency = this.docFrequencies.get(term) ?? 0;
    return Math.log(1 + (this.docs.length - docFrequency + 0.5) / (docFrequency + 0.5));
  }
}

function indexChunk(chunk: Chunk): IndexedChunk {
  // Headings are indexed with the body so a query naming the topic finds its section.
  const tokens = tokenize(`${chunk.title} ${chunk.section} ${chunk.text}`);
  const termFrequencies = new Map<string, number>();
  for (const token of tokens) {
    termFrequencies.set(token, (termFrequencies.get(token) ?? 0) + 1);
  }
  return { chunk, termFrequencies, length: tokens.length };
}
