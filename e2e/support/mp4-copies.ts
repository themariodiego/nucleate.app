import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

const exec = promisify(execFile);

/** H.264 in the form older iPhones play, with the index first so that a phone starts playing at once. */
const forPhones = [
  ...['-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p'],
  ...['-movflags', '+faststart', '-an'],
];

/**
 * Part of every run: each video a test recorded gets an MP4 copy beside it, `video.mp4` next to
 * `video.webm`. Playwright records WebM, which an iPhone does not play, and the product owner
 * watches the evidence on a phone. A run that cannot make a copy fails, and says why.
 */
export default class Mp4Copies implements Reporter {
  readonly #copies: Promise<unknown>[] = [];

  onTestEnd(_test: TestCase, result: TestResult): void {
    for (const { name, path } of result.attachments) {
      if (name !== 'video' || !path) continue;
      const copy = path.replace(/\.webm$/, '.mp4');
      this.#copies.push(exec('ffmpeg', ['-v', 'error', '-y', '-i', path, ...forPhones, copy]));
    }
  }

  async onEnd(): Promise<{ status: 'failed' } | undefined> {
    const failed = (await Promise.allSettled(this.#copies)).filter(
      (copy) => copy.status === 'rejected',
    );
    if (failed.length === 0) return undefined;
    process.stderr.write(
      `\n${failed.length} of ${this.#copies.length} videos got no MP4 copy. The copies are made ` +
        'with ffmpeg, which must be installed with H.264 (libx264).\n' +
        `${String(failed[0]?.reason)}\n`,
    );
    return { status: 'failed' };
  }

  printsToStdio(): boolean {
    return false;
  }
}
