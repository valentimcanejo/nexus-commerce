// PostToolUse: format what Claude writes with the project's own Prettier, so style never needs review.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';

// Each package has its own Prettier and config; files outside them are left alone.
const PACKAGES = ['api', 'web'];

const input = JSON.parse(readFileSync(0, 'utf8'));
const filePath = input.tool_input?.file_path;
const projectDir = resolve(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? '.');

const isInside = (dir, file) => {
  const rel = relative(dir, resolve(file));
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

const packageDir = filePath
  ? PACKAGES.map((name) => join(projectDir, name)).find((dir) => isInside(dir, filePath))
  : undefined;
const prettier = packageDir && join(packageDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

if (prettier && existsSync(prettier)) {
  try {
    execFileSync(process.execPath, [prettier, '--write', '--ignore-unknown', resolve(filePath)], {
      cwd: packageDir,
      stdio: 'ignore',
    });
  } catch {
    // A file Prettier can't parse yet is left as is; lint and CI will still flag it.
  }
}
