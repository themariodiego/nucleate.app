import { z } from 'zod';

// zod makes a faster parser by evaluating a string, where that is allowed, and finds out by trying
// as a schema is made. The pages' content security policy does not allow it and reports every try,
// so zod is told not to before the first schema exists: every schema here takes `z` from this file.
z.config({ jitless: true });

export { z };
