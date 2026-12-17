// A job log and the same job's complete log in GitHub's run archive are two official reads of
// the same evidence. Some cloud runners can reach only the second download host.
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { GitHubNotReached } from './github.mjs';

const exec = promisify(execFile);

/** @param {string[]} entries @param {string} name */
export function jobLogEntry(entries, name) {
  // A root job log has an ordinal prefix. Never select a step log or let unzip interpret a glob.
  if (!name || /[\\/\n\r*?[\]]/.test(name)) return undefined;
  const matches = entries.filter(
    (entry) => /^\d+_/.test(entry) && entry.replace(/^\d+_/, '') === name + '.txt',
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Reads logs for one or more jobs of a single run. When GitHub's direct job-log host cannot be
 * reached, downloads the run attempt's log archive once and reuses it across remaining jobs of
 * that run until `close()` cleans up the temporary folder.
 * @param {import('./checks-runs.mjs').Read} read
 * @param {import('./checks-runs.mjs').Run} run
 * @param {import('./checks-runs.mjs').Job[]} jobs
 */
export function jobLogReader(read, run, jobs) {
  /** @type {{ directory: string, zip: string, entries: string[], directError: unknown } | undefined} */
  let archive;

  /** @param {string} zip @param {string[]} entries @param {import('./checks-runs.mjs').Job} job @param {unknown} fallbackError */
  async function extract(zip, entries, job, fallbackError) {
    if (!job.name || jobs.filter((other) => other.name === job.name).length !== 1) {
      throw fallbackError;
    }
    const entry = jobLogEntry(entries, job.name);
    if (!entry) throw fallbackError;
    const { stdout: body } = await exec('unzip', ['-p', zip, entry], {
      maxBuffer: 64 * 1024 * 1024,
    });
    return { status: 200, body };
  }

  return {
    /** @param {import('./checks-runs.mjs').Job} job */
    async readLog(job) {
      if (archive) {
        return extract(archive.zip, archive.entries, job, archive.directError);
      }
      try {
        return await read(`/actions/jobs/${job.id}/logs`);
      } catch (error) {
        if (
          !(error instanceof GitHubNotReached) ||
          !run.run_attempt ||
          !job.name ||
          jobs.filter((other) => other.name === job.name).length !== 1
        ) {
          throw error;
        }
        const directory = await mkdtemp(join(tmpdir(), 'nucleate-job-log-'));
        try {
          const zip = join(directory, 'logs.zip');
          const saved = await read(`/actions/runs/${run.id}/attempts/${run.run_attempt}/logs`, {
            saveTo: zip,
          });
          if (saved.status !== 200) throw error;
          const { stdout: list } = await exec('unzip', ['-Z1', zip]);
          const entries = list.split('\n');
          archive = { directory, zip, entries, directError: error };
        } catch (archiveError) {
          await rm(directory, { recursive: true, force: true });
          throw archiveError;
        }
        return extract(archive.zip, archive.entries, job, error);
      }
    },
    async close() {
      if (!archive) return;
      const { directory } = archive;
      archive = undefined;
      await rm(directory, { recursive: true, force: true });
    },
  };
}

/**
 * @param {import('./checks-runs.mjs').Read} read
 * @param {import('./checks-runs.mjs').Run} run
 * @param {import('./checks-runs.mjs').Job} job
 * @param {import('./checks-runs.mjs').Job[]} jobs
 */
export async function jobLog(read, run, job, jobs) {
  const logs = jobLogReader(read, run, jobs);
  try {
    return await logs.readLog(job);
  } finally {
    await logs.close();
  }
}
