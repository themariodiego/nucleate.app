// pnpm app:doctor: says in plain words what this machine is missing and how to fix it.
// It has to run on a Node too old for the project (back to 18.20) and before anything is installed,
// so it uses only what Node ships.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import manifest from '../package.json' with { type: 'json' };
import {
  checkNode,
  checkPackagesAndBrowser,
  checkPnpm,
  checkUnzip,
  checkVideoTools,
  report,
} from './lib/doctor-checks.mjs';

const pnpm = spawnSync('pnpm', ['--version'], { encoding: 'utf8' });
const chromium = await import('@playwright/test').then(
  ({ chromium }) => chromium.executablePath(),
  () => undefined,
);

const ffmpeg = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
const ffprobe = spawnSync('ffprobe', ['-version']);
const unzip = spawnSync('unzip', ['-v']);

const checks = [
  checkNode(process.versions.node, manifest.engines.node.replace('>=', '')),
  checkPnpm(
    pnpm.status === 0 ? pnpm.stdout.trim() : undefined,
    manifest.packageManager.replace('pnpm@', ''),
  ),
  ...checkPackagesAndBrowser(chromium, existsSync),
  ...checkVideoTools(ffmpeg.status === 0 ? ffmpeg.stdout : undefined, ffprobe.status === 0),
  checkUnzip(unzip.status === 0),
];
process.stdout.write(`Checking this machine for nucleate.app\n\n${report(checks)}`);
process.exitCode = checks.every((check) => check.ok) ? 0 : 1;
