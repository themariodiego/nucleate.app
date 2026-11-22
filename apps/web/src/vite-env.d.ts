/// <reference types="vite/client" />

/** Whether this build is for the local app or the preview. Set in vite.config.ts when the app is built. */
declare const __LOCAL_OR_PREVIEW__: boolean;

/**
 * Whether sign-in by link answers where this build runs: in the local app only, until there is a
 * provider that sends email (apps/worker/src/auth/sign-in.ts). Set in vite.config.ts.
 */
declare const __SIGN_IN_LINKS__: boolean;
