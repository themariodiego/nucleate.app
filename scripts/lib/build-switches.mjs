/**
 * Whether a build of the web app carries the components page. Only the local app and the preview
 * do. The answer is yes for those two and no for everything else, named or not, so that production
 * cannot get the page because someone forgot to say which environment a build is for.
 * @param {{ command: 'serve' | 'build', cloudflareEnv: string | undefined }} build Vite's command,
 *   and the Cloudflare environment the app is built for (`CLOUDFLARE_ENV`), if one was named.
 */
export function carriesComponentsPage({ command, cloudflareEnv }) {
  if (cloudflareEnv === 'preview') return true;
  return command === 'serve' && cloudflareEnv === undefined;
}
