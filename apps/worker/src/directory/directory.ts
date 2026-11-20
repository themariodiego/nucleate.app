import { drizzle } from 'drizzle-orm/d1';

/** The directory: who can sign in, and which chapters they belong to. It holds no chapter content. */
export const openDirectory = (env: Env) => drizzle(env.DIRECTORY, { casing: 'snake_case' });
