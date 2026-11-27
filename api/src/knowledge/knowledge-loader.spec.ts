import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadKnowledge } from './knowledge-loader.js';

function tempDir(files: Record<string, string>): URL {
  const dir = mkdtempSync(join(tmpdir(), 'knowledge-'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return pathToFileURL(`${dir}/`);
}

describe('loadKnowledge', () => {
  it('chunks markdown and text files, tagging each chunk with its file name', () => {
    const dir = tempDir({
      'entregas.md': '# Entregas\n## Prazos\nAté 5 dias.',
      'notas.txt': 'Atendimento das 8h às 18h.',
    });

    expect(loadKnowledge(dir).map((chunk) => [chunk.source, chunk.section])).toEqual([
      ['entregas.md', 'Prazos'],
      ['notas.txt', 'notas.txt'],
    ]);
  });

  it('ignores unsupported files', () => {
    const dir = tempDir({ 'a.md': '# A\n## S\nTexto', 'orders.json': '[]' });

    expect(loadKnowledge(dir).map((chunk) => chunk.source)).toEqual(['a.md']);
  });

  it('fails fast when the directory has no documents', () => {
    expect(() => loadKnowledge(tempDir({}))).toThrow('No knowledge documents found');
  });
});
