// PostToolUse: format what Claude writes with the project's own Prettier, so style never needs review.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const filePath = input.tool_input?.file_path;
const apiDir = resolve(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? '.', 'api');
const prettier = join(apiDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

const insideApi = (file) => {
  const rel = relative(apiDir, resolve(file));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

if (filePath && insideApi(filePath) && existsSync(prettier)) {
  try {
    execFileSync(process.execPath, [prettier, '--write', '--ignore-unknown', resolve(filePath)], {
      cwd: apiDir,
      stdio: 'ignore',
    });
  } catch {
    // A file Prettier can't parse yet is left as is; lint and CI will still flag it.
  }
}
