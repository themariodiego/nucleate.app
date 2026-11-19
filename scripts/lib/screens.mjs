/**
 * The two sizes a screen is looked at in, by the phone run of the browser tests and by `pnpm look`,
 * and the size of the video a recorded test is cut into. Chromium is the only browser this project
 * installs, so "phone" means Chromium at a phone's size with touch. It is not a phone's own browser.
 */
export const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
export const desktop = { viewport: { width: 1440, height: 900 } };
/** A video is 1280 by 720, and so is the window a recorded test starts in. */
export const frame = { width: 1280, height: 720 };
