/// <reference types="vite/client" />

/** Whether this build is for the local app or the preview. Set in vite.config.ts when the app is built. */
declare const __LOCAL_OR_PREVIEW__: boolean;

/**
 * Whether sign-in by link and invitations answer where this build runs: in the local app and on
 * the preview, where an email is a row of an outbox, until there is a provider that sends email
 * (apps/worker/src/auth/outbox.ts). Set in vite.config.ts.
 */
declare const __SIGN_IN_LINKS__: boolean;

/** The built app version, read from root package.json in vite.config.ts (story 10.1). */
declare const __APP_VERSION__: string;
