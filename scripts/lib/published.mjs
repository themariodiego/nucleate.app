/** Where this project is published. The preview and gallery hold demo data only; production holds real members. */

/** The preview of the app: the newest epic branch, with demo data that each deploy resets. */
export const preview = 'https://demo.nucleate.app';
/**
 * The real-member pilot deployment (answer A25). It runs as `env.production` with live Resend
 * delivery and zero demo routes. Preview builds are still refused if they ever name this host
 * (`scripts/lib/builds.mjs`).
 */
export const production = 'https://dk.nucleate.app';
/** The evidence gallery: a page per story with the video of each acceptance criterion. */
export const gallery = 'https://nucleate-app-evidence.pages.dev';
/**
 * The gallery's two parts in Cloudflare, under one name that says what they are for: an R2 bucket
 * that holds its pages and videos, and a Pages project whose one function reads that bucket.
 */
export const galleryBucket = 'nucleate-app-evidence';
export const galleryProject = 'nucleate-app-evidence';
/** The Cloudflare account preview and the gallery are in. It is an address, not a secret: the Worker's configuration names it too. */
export const account = 'e38e3f368f8ecc7f86e754703d5d1c44';
/**
 * The Cloudflare account production deploys to. Currently matches `account` for the interim Q60
 * Denmark pilot; switching production to its own dedicated Cloudflare account under A24/Q33
 * changes this constant and `apps/worker/wrangler.jsonc` `env.production.account_id` without
 * touching preview.
 */
export const productionAccount = 'e38e3f368f8ecc7f86e754703d5d1c44';
/**
 * The preview's directory, a D1 database in the EU. A Worker is bound to a database by its id, so
 * a deploy to the preview is held to this one by its id and not only by its name.
 */
export const previewDirectory = {
  name: 'nucleate-directory-preview',
  id: '463e3982-7113-42c7-93f9-f8ea9338654f',
};
