import { existsSync, readFileSync } from 'node:fs';

/** The names of the local settings and their safe defaults. Committed. */
export const exampleFile = new URL('../../.dev.vars.example', import.meta.url);
/** The real local settings, written by app:setup next to the Worker's configuration. Never committed. */
export const settingsFile = new URL('../../apps/worker/.dev.vars', import.meta.url);

/**
 * Reads `NAME=value` lines.
 * @param {URL} file
 * @returns {Record<string, string | undefined>}
 */
export function readSettings(file = settingsFile) {
  /** @type {Record<string, string | undefined>} */
  const settings = {};
  if (!existsSync(file)) return settings;
  for (const [, name = '', value] of readFileSync(file, 'utf8').matchAll(/^(\w+)=(.*)$/gm)) {
    settings[name] = value;
  }
  return settings;
}

/** The one address this checkout's app answers on. The environment wins, so two checkouts can run side by side. */
export function appOrigin() {
  const origin =
    process.env.APP_ORIGIN ?? readSettings().APP_ORIGIN ?? readSettings(exampleFile).APP_ORIGIN;
  if (!origin) throw new Error('APP_ORIGIN is missing from the example settings file.');
  return origin;
}
