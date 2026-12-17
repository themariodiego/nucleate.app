import { expect, test } from 'vitest';
import { hasSignInLinks, isForLocalOrPreview } from './build-switches.mjs';

/** @type {{ command: 'serve' | 'build', cloudflareEnv: string | undefined, carries: boolean, signInLinks: boolean, because: string }[]} */
const builds = [
  {
    command: 'serve',
    cloudflareEnv: undefined,
    carries: true,
    signInLinks: true,
    because: 'the local app',
  },
  {
    command: 'build',
    cloudflareEnv: 'preview',
    carries: true,
    signInLinks: true,
    because: 'the preview',
  },
  {
    command: 'serve',
    cloudflareEnv: 'preview',
    carries: true,
    signInLinks: true,
    because: 'the preview, run locally',
  },
  {
    command: 'build',
    cloudflareEnv: 'production',
    carries: false,
    signInLinks: true,
    because: 'production',
  },
  {
    command: 'serve',
    cloudflareEnv: 'production',
    carries: false,
    signInLinks: true,
    because: 'production, run locally',
  },
  {
    command: 'build',
    cloudflareEnv: undefined,
    carries: false,
    signInLinks: false,
    because: 'a build for no named environment',
  },
  {
    command: 'build',
    cloudflareEnv: 'staging',
    carries: false,
    signInLinks: false,
    because: 'an environment nobody listed',
  },
  {
    command: 'build',
    cloudflareEnv: '',
    carries: false,
    signInLinks: false,
    because: 'an empty environment name',
  },
];

test.each(builds)(
  '$because: local/preview-only=$carries, sign-in links=$signInLinks',
  ({ command, cloudflareEnv, carries, signInLinks }) => {
    expect(isForLocalOrPreview({ command, cloudflareEnv })).toBe(carries);
    expect(hasSignInLinks({ command, cloudflareEnv })).toBe(signInLinks);
  },
);
