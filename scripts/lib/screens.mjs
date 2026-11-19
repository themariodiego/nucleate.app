/**
 * The two sizes a screen is looked at in: by the phone run of the browser tests and by `pnpm look`.
 * Chromium is the only browser this project installs, so "phone" means Chromium at a phone's size
 * with touch. It is not a phone's own browser.
 */
export const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
export const desktop = { viewport: { width: 1440, height: 900 } };
