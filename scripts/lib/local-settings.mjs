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

/**
 * The local settings `pnpm app:setup` writes: every name of the example file, with a value. A value
 * that is already there stays, so a second run keeps the secrets of the first and whatever a person
 * has set by hand, also under a name the example does not have. A name with no value yet, or with
 * an empty one, gets a fresh secret if it holds a secret, and the example's default if not.
 * @param {Record<string, string | undefined>} example the names, with their defaults
 * @param {Record<string, string | undefined>} existing what the settings file holds now
 * @param {() => string} freshSecret
 * @returns {Record<string, string>}
 */
export function settingsToWrite(example, existing, freshSecret) {
  /** @type {Record<string, string>} */
  const settings = {};
  for (const [name, fallback = ''] of Object.entries({ ...existing, ...example })) {
    const kept = existing[name];
    // An empty value is no value.
    if (kept) settings[name] = kept;
    else settings[name] = /_(SECRET|TOKEN)$/.test(name) ? freshSecret() : fallback;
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
