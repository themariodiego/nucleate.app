/**
 * The words of the demo page and of the link that leads to it. Like the components page's, they
 * are kept beside it and not in the app's catalogue: the page is not part of the product, and is
 * left out of production builds with its words.
 */
export const words = {
  link: 'Try it with demo data',
  title: 'Try it with demo data',
  intro:
    'This is a preview. It holds two invented chapters and nothing real, and starts afresh with each new version. Choose who to be.',
  person: (name: string, role: string) => `${name}, ${role}`,
  notSignedIn: 'You are not signed in. Try again.',
} as const;
