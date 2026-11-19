// Roobert is a paid typeface. Its file is never in the repository: a person with the licence puts
// it in brand/nucleate/fonts/, which git ignores. Vite looks there when the app is built or
// started. A build without the file knows nothing of it and asks the network for nothing.
const files = import.meta.glob<string>('../../../brand/nucleate/fonts/Roobert-Regular.woff2', {
  eager: true,
  query: '?url',
  import: 'default',
});
const [file] = Object.values(files);

/** Whether this build carries Roobert. Without it the font stack goes on to Arial. */
export const hasRoobert = file !== undefined;

/** Offers Roobert to the page under the name the font stack asks for first. Text shows in Arial until it has arrived. */
export function loadBrandFont() {
  if (!file) return;
  document.fonts.add(new FontFace('Roobert', `url(${JSON.stringify(file)})`, { display: 'swap' }));
}
