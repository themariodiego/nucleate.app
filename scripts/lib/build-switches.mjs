/**
 * Whether a build carries what is for the local app and the preview only: the components page of
 * the web app, and the demo routes of the Worker, the demo sign-in among them. The answer is yes
 * for those two and no for everything else, named or not, so that production cannot get either
 * because someone forgot to say which environment a build is for.
 * @param {{ command: 'serve' | 'build', cloudflareEnv: string | undefined }} build Vite's command,
 *   and the Cloudflare environment the app is built for (`CLOUDFLARE_ENV`), if one was named.
 */
export function isForLocalOrPreview({ command, cloudflareEnv }) {
  if (cloudflareEnv === 'preview') return true;
  return command === 'serve' && cloudflareEnv === undefined;
}
