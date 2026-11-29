// PreToolUse: the user reviews and commits everything, so Claude must never commit or push.
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const command = String(input.tool_input?.command ?? '');

// Matches "git commit", "git push" and forms with options in between, like "git -C api commit".
const gitWrite = /\bgit\b(?:\s+-{1,2}[\w-]+(?:[=\s]+\S+)?)*\s+(commit|push)\b/;

if (gitWrite.test(command)) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason:
          'Project rule: Claude never runs git commit or git push. Suggest a commit message instead.',
      },
    }),
  );
}
