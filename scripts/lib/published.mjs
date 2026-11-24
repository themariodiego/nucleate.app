/** Where this project is published. Both hold demo data and recordings of it, and nothing real. */

/** The preview of the app: the newest epic branch, with demo data that each deploy resets. */
export const preview = 'https://demo.nucleate.app';
/**
 * Where the preview was until 24 November 2026 (answer A25). That address is kept for the pilot's
 * real members, so nothing of the preview may answer there: each deploy looks
 * (scripts/lib/address-before.mjs). Nothing here makes or holds that address for anybody.
 *
 * This and the deploy's look have an end: both are removed in the change of Epic 12 that puts
 * production at that address. What stands there then is production's, not the preview's to ask.
 */
export const previewBefore = 'https://dk.nucleate.app';
/** The evidence gallery: a page per story with the video of each acceptance criterion. */
export const gallery = 'https://nucleate-app-evidence.pages.dev';
/**
 * The gallery's two parts in Cloudflare, under one name that says what they are for: an R2 bucket
 * that holds its pages and videos, and a Pages project whose one function reads that bucket.
 */
export const galleryBucket = 'nucleate-app-evidence';
export const galleryProject = 'nucleate-app-evidence';
/** The Cloudflare account both are in. It is an address, not a secret: the Worker's configuration names it too. */
export const account = 'e38e3f368f8ecc7f86e754703d5d1c44';
/**
 * The preview's directory, a D1 database in the EU. A Worker is bound to a database by its id, so
 * a deploy to the preview is held to this one by its id and not only by its name.
 */
export const previewDirectory = {
  name: 'nucleate-directory-preview',
  id: '463e3982-7113-42c7-93f9-f8ea9338654f',
};
