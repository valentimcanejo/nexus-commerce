import { describe, expect, it } from 'vitest';
import { Bm25Index } from './bm25.js';
import type { Chunk } from './chunker.js';

function chunk(id: string, section: string, text: string): Chunk {
  return { id, source: `${id}.md`, title: 'Política de Teste', section, text };
}

const chunks = [
  chunk('frete', 'Frete grátis', 'Compras acima de cem reais têm frete grátis.'),
  chunk('garantia', 'Garantia', 'A garantia de fábrica cobre defeitos por um ano.'),
  chunk('pagamento', 'Pagamento', 'Aceitamos cartão de crédito e boleto bancário.'),
];

const index = new Bm25Index(chunks);
const anyCoverage = { limit: 10, minCoverage: 0 };

describe('Bm25Index.search', () => {
  it('ranks the chunk that matches the query first', () => {
    const [top] = index.search('garantia de fábrica', anyCoverage);

    expect(top?.chunk.id).toBe('garantia');
    expect(top?.coverage).toBe(1);
  });

  it('matches section headings, not only the body', () => {
    const headingOnly = new Bm25Index([chunk('x', 'Reembolso', 'Feito em até 5 dias.')]);

    expect(headingOnly.search('reembolso', anyCoverage)).toHaveLength(1);
  });

  it('respects the limit', () => {
    expect(index.search('política', { limit: 1, minCoverage: 0 })).toHaveLength(1);
  });

  it('returns nothing when no term matches', () => {
    expect(index.search('programa de fidelidade', anyCoverage)).toEqual([]);
  });

  it('filters out hits where only common terms match', () => {
    const hits = index.search('política de parcelamento', { limit: 10, minCoverage: 0.5 });

    expect(hits).toEqual([]);
  });

  it('reports partial coverage when only some distinctive terms match', () => {
    const [top] = index.search('garantia estendida', anyCoverage);

    expect(top?.chunk.id).toBe('garantia');
    expect(top?.coverage).toBeGreaterThan(0);
    expect(top?.coverage).toBeLessThan(1);
  });

  it('returns nothing for a query made only of stopwords', () => {
    expect(index.search('o que é isso?', anyCoverage)).toEqual([]);
  });

  it('returns nothing on an empty index', () => {
    expect(new Bm25Index([]).search('garantia', anyCoverage)).toEqual([]);
  });
});
