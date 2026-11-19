import { expect, test } from 'vitest';
import { isForLocalOrPreview } from './build-switches.mjs';

/** @type {{ command: 'serve' | 'build', cloudflareEnv: string | undefined, carries: boolean, because: string }[]} */
const builds = [
  { command: 'serve', cloudflareEnv: undefined, carries: true, because: 'the local app' },
  { command: 'build', cloudflareEnv: 'preview', carries: true, because: 'the preview' },
  {
    command: 'serve',
    cloudflareEnv: 'preview',
    carries: true,
    because: 'the preview, run locally',
  },
  { command: 'build', cloudflareEnv: 'production', carries: false, because: 'production' },
  {
    command: 'serve',
    cloudflareEnv: 'production',
    carries: false,
    because: 'production, run locally',
  },
  {
    command: 'build',
    cloudflareEnv: undefined,
    carries: false,
    because: 'a build for no named environment',
  },
  {
    command: 'build',
    cloudflareEnv: 'staging',
    carries: false,
    because: 'an environment nobody listed',
  },
  { command: 'build', cloudflareEnv: '', carries: false, because: 'an empty environment name' },
];

test.each(builds)(
  '$because: what is for local and preview only is built in: $carries',
  ({ command, cloudflareEnv, carries }) => {
    expect(isForLocalOrPreview({ command, cloudflareEnv })).toBe(carries);
  },
);
