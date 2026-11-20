/**
 * The server's clock. Everything on the server that needs to know what time it is asks here and
 * nowhere else, so that a test can say what time it is (docs/TEST_STRATEGY.md, section 2).
 */
export const clock = {
  now: (): Date => new Date(),
};
