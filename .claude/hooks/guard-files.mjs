#!/usr/bin/env node
// PreToolUse hook for Read, Edit, Write, MultiEdit and NotebookEdit.
// Keeps secrets unread and keeps the guardrails themselves out of agents' reach.
import { readFileSync } from 'node:fs';
import { resolve, basename, sep } from 'node:path';
import { tmpdir } from 'node:os';

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  process.exit(0);
}

const tool = String(input?.tool_name ?? '');
const ti = input?.tool_input ?? {};
const raw = ti.file_path || ti.notebook_path || ti.path || '';
if (!raw) process.exit(0);

const cwd = input?.cwd || process.cwd();
const root = resolve(process.env.CLAUDE_PROJECT_DIR || cwd);
const file = resolve(cwd, raw);
const rel = file.startsWith(root + sep) ? file.slice(root.length + 1).split(sep).join('/') : null;
const name = basename(file);
const isWrite = /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool);

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `Blocked by guard-files: ${reason}`,
      },
    }),
  );
  process.exit(0);
}

// Secrets: never read, never written.
if (/^\.env(\..+)?$/.test(name) && name !== '.env.example') {
  deny('.env files hold secrets. Put variable names in .env.example and ask the human for values.');
}
if (/\.(pem|key|p12|pfx)$/i.test(name)) deny('key files are off limits.');
if (/^\.dev\.vars(\..+)?$/.test(name) && name !== '.dev.vars.example') {
  deny('.dev.vars holds local secrets. Names go in .dev.vars.example.');
}
if (rel && /(^|\/)e2e\/\.auth\//.test(rel)) deny('saved sign-in sessions are off limits.');
if (/(^|[\\/])\.(ssh|aws|gnupg)([\\/]|$)/.test(file)) deny('credential folders are off limits.');

if (isWrite) {
  const inTmp = file.startsWith(resolve(tmpdir()) + sep) || file.startsWith('/tmp/');
  if (!rel && !inTmp) {
    deny(`writes stay inside the project (${root}). "${raw}" is outside it.`);
  }
  if (rel) {
    if (/^\.claude\/hooks\//.test(rel) || rel === '.claude/settings.json') {
      deny('guardrail files are changed by a human. Describe the change you want in docs/STATE.md under "Needs a human".');
    }
    if (/^brand\//.test(rel)) {
      deny('brand assets are supplied by the organisation and are not edited by agents.');
    }
    if (rel === 'docs/tracker/board.json') {
      deny('the board changes only through node scripts/board.mjs (move, comment, evidence).');
    }
    if (/^docs\/(prds|epics|stories)\//.test(rel) && process.env.NUCLEATE_PO_EDIT !== '1') {
      deny('the PRD, epics and stories belong to the product owner. A story that looks wrong is a question for them: write it in docs/handoff/questions.md.');
    }
    if (/^\.github\/CODEOWNERS$/.test(rel)) {
      deny('code ownership is set by a human.');
    }
  }
}

process.exit(0);
