import { readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { type Chunk, chunkMarkdown } from './chunker.js';

const SUPPORTED_EXTENSIONS = new Set(['.md', '.txt']);

export function loadKnowledge(dir: URL): Chunk[] {
  const files = readdirSync(dir)
    .filter((file) => SUPPORTED_EXTENSIONS.has(extname(file).toLowerCase()))
    .sort();
  if (files.length === 0) throw new Error(`No knowledge documents found in ${dir.pathname}`);

  return files.flatMap((file) => chunkMarkdown(file, readFileSync(new URL(file, dir), 'utf8')));
}
