import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadKnowledge } from './knowledge-loader.js';

function tempDir(files: Record<string, string | Buffer>): URL {
  const dir = mkdtempSync(join(tmpdir(), 'knowledge-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return pathToFileURL(`${dir}/`);
}

describe('loadKnowledge', () => {
  it('chunks markdown and text files, tagging each chunk with its file name', async () => {
    const dir = tempDir({
      'entregas.md': '# Entregas\n## Prazos\nAté 5 dias.',
      'notas.txt': 'Atendimento das 8h às 18h.',
    });

    expect((await loadKnowledge(dir)).map((chunk) => [chunk.source, chunk.section])).toEqual([
      ['entregas.md', 'Prazos'],
      ['notas.txt', 'notas.txt'],
    ]);
  });

  it('ignores unsupported files', async () => {
    const dir = tempDir({ 'a.md': '# A\n## S\nTexto', 'orders.json': '[]' });

    expect((await loadKnowledge(dir)).map((chunk) => chunk.source)).toEqual(['a.md']);
  });

  it('loads files whose names are not valid in a URL', async () => {
    const dir = tempDir({ 'trocas#2026 100%.md': '# Trocas\n## Prazo\nAté 30 dias.' });

    expect((await loadKnowledge(dir)).map((chunk) => chunk.source)).toEqual([
      'trocas#2026 100%.md',
    ]);
  });

  it('extracts the text of each PDF page as its own chunk', async () => {
    const dir = tempDir({
      'garantia.pdf': pdfWithPages(['Garantia de 12 meses.', 'Acionamento pela central.']),
    });

    expect(
      (await loadKnowledge(dir)).map(({ source, section, text }) => ({ source, section, text })),
    ).toEqual([
      { source: 'garantia.pdf', section: 'Página 1', text: 'Garantia de 12 meses.' },
      { source: 'garantia.pdf', section: 'Página 2', text: 'Acionamento pela central.' },
    ]);
  });

  it('fails fast when the directory has no documents', async () => {
    await expect(loadKnowledge(tempDir({}))).rejects.toThrow('No knowledge documents found');
  });
});

// Smallest valid PDF with one line of Helvetica text per page, enough for text extraction.
function pdfWithPages(pages: string[]): Buffer {
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${String(id)} 0 R`).join(' ')}] /Count ${String(pages.length)} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.flatMap((text, index) => {
      const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(4 + index * 2 + 1)} 0 R >>`,
        `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
      ];
    }),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, index) => {
    const offset = pdf.length;
    pdf += `${String(index + 1)} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
