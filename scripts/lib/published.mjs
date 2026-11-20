/** Where this project is published. Both hold demo data and recordings of it, and nothing real. */

/** The preview of the app: the newest epic branch, with demo data that each deploy resets. */
export const preview = 'https://dk.nucleate.app';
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
