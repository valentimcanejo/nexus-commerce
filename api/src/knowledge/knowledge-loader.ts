import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { extractText } from 'unpdf';
import { type Chunk, chunkMarkdown, chunkPages } from './chunker.js';

const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt', '.pdf']);

export async function loadKnowledge(dir: URL): Promise<Chunk[]> {
  const files = readdirSync(dir)
    .filter((file) => SUPPORTED_EXTENSIONS.has(extname(file).toLowerCase()))
    .sort();
  if (files.length === 0) throw new Error(`No knowledge documents found in ${dir.pathname}`);

  const chunks = await Promise.all(files.map((file) => loadFile(file, new URL(file, dir))));
  return chunks.flat();
}

async function loadFile(file: string, url: URL): Promise<Chunk[]> {
  if (extname(file).toLowerCase() === '.pdf') {
    const { text: pages } = await extractText(new Uint8Array(await readFile(url)));
    return chunkPages(file, pages);
  }
  return chunkMarkdown(file, await readFile(url, 'utf8'));
}
