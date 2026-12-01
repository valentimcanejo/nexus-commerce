import { describe, expect, it } from 'vitest';
import type { Chunk } from './chunker.js';
import { loadKnowledge } from './knowledge-loader.js';
import { KnowledgeService } from './knowledge.service.js';

function chunk(source: string, section: string, text: string): Chunk {
  return { id: `${source}#${section}`, source, title: 'Política', section, text };
}

describe('KnowledgeService.search', () => {
  const service = new KnowledgeService([
    chunk('garantia.md', 'Garantia', 'A garantia de fábrica cobre defeitos por um ano.'),
    chunk('pagamento.md', 'Pagamento', 'Aceitamos cartão de crédito e boleto bancário.'),
  ]);

  it('returns matching text with a structured citation', () => {
    expect(service.search('garantia de fábrica')).toEqual([
      {
        citation: { source: 'garantia.md', title: 'Política', section: 'Garantia' },
        text: 'A garantia de fábrica cobre defeitos por um ano.',
      },
    ]);
  });

  it('returns nothing when the knowledge base does not cover the topic', () => {
    expect(service.search('política de parcelamento')).toEqual([]);
  });

  it('returns at most three results', () => {
    const many = new KnowledgeService(
      Array.from({ length: 5 }, (_, i) => chunk(`doc${String(i)}.md`, 'Frete', 'Frete grátis.')),
    );

    expect(many.search('frete')).toHaveLength(3);
  });
});

const policyChunks = await loadKnowledge(new URL('../../knowledge/', import.meta.url));

describe('KnowledgeService with the policy documents', () => {
  const service = new KnowledgeService(policyChunks);

  it('finds the electronics returns policy', () => {
    const [top] = service.search('devolução de eletrônicos');

    expect(top?.citation).toMatchObject({
      source: 'devolucoes.md',
      section: 'Devolução de eletrônicos',
    });
  });

  it('finds the late delivery policy', () => {
    const [top] = service.search('pedido atrasado');

    expect(top?.citation).toMatchObject({ source: 'entregas.md', section: 'Atrasos na entrega' });
  });

  it('finds a policy that only exists as a PDF, citing the page', () => {
    const [top] = service.search('reembolso do cancelamento pago com pix');

    expect(top?.citation).toMatchObject({ source: 'cancelamentos.pdf', section: 'Página 3' });
  });

  it('acknowledges a policy that does not exist', () => {
    expect(service.search('programa de fidelidade')).toEqual([]);
  });
});
