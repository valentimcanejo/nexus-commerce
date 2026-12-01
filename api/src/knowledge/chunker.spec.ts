import { describe, expect, it } from 'vitest';
import { chunkMarkdown, chunkPages } from './chunker.js';

describe('chunkMarkdown', () => {
  it('creates one chunk per ## section with document title and section heading', () => {
    const markdown = [
      '# Política de Entregas',
      '',
      '## Prazos',
      'Até 5 dias úteis.',
      '',
      '## Rastreio',
      'Código gerado no envio.',
    ].join('\n');

    expect(chunkMarkdown('entregas.md', markdown)).toEqual([
      {
        id: 'entregas.md#0',
        source: 'entregas.md',
        title: 'Política de Entregas',
        section: 'Prazos',
        text: 'Até 5 dias úteis.',
      },
      {
        id: 'entregas.md#1',
        source: 'entregas.md',
        title: 'Política de Entregas',
        section: 'Rastreio',
        text: 'Código gerado no envio.',
      },
    ]);
  });

  it('keeps text before the first section as a chunk named after the title', () => {
    const chunks = chunkMarkdown('doc.md', '# Título\nIntrodução.\n## Seção\nCorpo.');

    expect(chunks.map((chunk) => [chunk.section, chunk.text])).toEqual([
      ['Título', 'Introdução.'],
      ['Seção', 'Corpo.'],
    ]);
  });

  it('keeps ### subsections inside their parent section', () => {
    const [chunk] = chunkMarkdown('doc.md', '# T\n## Seção\nA\n### Sub\nB');

    expect(chunk?.text).toBe('A\n### Sub\nB');
  });

  it('skips sections without content', () => {
    const chunks = chunkMarkdown('doc.md', '# T\n## Vazia\n\n## Cheia\nTexto');

    expect(chunks.map((chunk) => chunk.section)).toEqual(['Cheia']);
  });

  it('treats a document without headings as a single chunk named after the source', () => {
    const chunks = chunkMarkdown('notas.txt', 'Linha 1\nLinha 2');

    expect(chunks).toEqual([
      {
        id: 'notas.txt#0',
        source: 'notas.txt',
        title: 'notas.txt',
        section: 'notas.txt',
        text: 'Linha 1\nLinha 2',
      },
    ]);
  });

  it('handles CRLF line endings', () => {
    const chunks = chunkMarkdown('doc.md', '# T\r\n## Seção\r\nTexto\r\n');

    expect(chunks).toMatchObject([{ section: 'Seção', text: 'Texto' }]);
  });
});

describe('chunkPages', () => {
  it('creates one chunk per page, cited by page number', () => {
    expect(
      chunkPages('garantia.pdf', ['Prazo de 12 meses.', '  ', 'Central de atendimento.']),
    ).toEqual([
      {
        id: 'garantia.pdf#0',
        source: 'garantia.pdf',
        title: 'garantia.pdf',
        section: 'Página 1',
        text: 'Prazo de 12 meses.',
      },
      {
        id: 'garantia.pdf#1',
        source: 'garantia.pdf',
        title: 'garantia.pdf',
        section: 'Página 3',
        text: 'Central de atendimento.',
      },
    ]);
  });

  it('splits a long page by lines into numbered parts', () => {
    const line = 'x'.repeat(1000);

    const chunks = chunkPages('longo.pdf', [`${line}\n${line}`]);

    expect(chunks.map((chunk) => chunk.section)).toEqual([
      'Página 1, parte 1',
      'Página 1, parte 2',
    ]);
    expect(chunks.map((chunk) => chunk.text)).toEqual([line, line]);
  });
});
