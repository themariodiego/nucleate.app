#!/usr/bin/env node
// PostToolUse hook for Bash. Appends every shell command to .claude/logs/bash.log
// so a human can see afterwards what ran, by which agent, in which folder.
import { readFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const root = resolve(process.env.CLAUDE_PROJECT_DIR || input?.cwd || process.cwd());
  const dir = join(root, '.claude', 'logs');
  mkdirSync(dir, { recursive: true });
  const line = {
    at: new Date().toISOString(),
    session: input?.session_id ?? null,
    agent: input?.agent_type ?? 'main',
    cwd: input?.cwd ?? null,
    command: String(input?.tool_input?.command ?? '').slice(0, 2000),
  };
  appendFileSync(join(dir, 'bash.log'), JSON.stringify(line) + '\n');
} catch {
  // Logging must never block work.
}
process.exit(0);
