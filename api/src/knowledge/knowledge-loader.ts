import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractText } from 'unpdf';
import { type Chunk, chunkMarkdown, chunkPages } from './chunker.js';

const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt', '.pdf']);

export async function loadKnowledge(dir: URL): Promise<Chunk[]> {
  const files = readdirSync(dir)
    .filter((file) => SUPPORTED_EXTENSIONS.has(extname(file).toLowerCase()))
    .sort();
  if (files.length === 0) throw new Error(`No knowledge documents found in ${dir.pathname}`);

  // A path join, not new URL(file, dir): a file name with "#", "?" or "%" is not a valid URL.
  const dirPath = fileURLToPath(dir);
  const chunks = await Promise.all(files.map((file) => loadFile(file, join(dirPath, file))));
  return chunks.flat();
}

async function loadFile(file: string, path: string): Promise<Chunk[]> {
  if (extname(file).toLowerCase() === '.pdf') {
    const { text: pages } = await extractText(new Uint8Array(await readFile(path)));
    return chunkPages(file, pages);
  }
  return chunkMarkdown(file, await readFile(path, 'utf8'));
}
