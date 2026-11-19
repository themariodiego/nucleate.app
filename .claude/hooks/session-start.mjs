#!/usr/bin/env node
// SessionStart hook. Gives every new or resumed session the same short briefing:
// where the build stands, what is on the board, and which branch it is on.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve, join } from 'node:path';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  /* no input is fine */
}
const root = resolve(process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd());

function run(cmd) {
  try {
    return execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).toString().trim();
  } catch {
    return '';
  }
}

const parts = [];
const branch = run('git branch --show-current');
if (branch) parts.push(`Branch: ${branch}`);

const statePath = join(root, 'docs', 'STATE.md');
if (existsSync(statePath)) {
  const head = readFileSync(statePath, 'utf8').split('\n').slice(0, 45).join('\n');
  parts.push('--- docs/STATE.md (top) ---\n' + head);
}

if (existsSync(join(root, 'scripts', 'board.mjs'))) {
  const board = run('node scripts/board.mjs summary');
  if (board) parts.push('--- Board ---\n' + board);
}

parts.push(
  'Reminders: read CLAUDE.md and docs/INDEX.md before acting. Work reaches main only through pull requests. ' +
    'No real member data and no production credentials in this session. If docs/STATE.md lists items under "Needs a human", raise them first.',
);

process.stdout.write(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: parts.join('\n\n'),
    },
  }),
);
process.exit(0);
