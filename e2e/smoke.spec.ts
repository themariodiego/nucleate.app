import { test } from './support/evidence';
import { smoke } from './support/smoke';

// The one test that says the app is alive. `@phone` runs it on a phone-sized screen as well.
test(
  'Smoke: signed out, only the sign-in screen; signed in as a demo member, the home screen',
  { tag: '@phone' },
  smoke,
);
