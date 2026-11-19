import { useState } from 'react';
// Inlined: the logotype arrives with the script, so it is in the screen's first paint and never a
// request behind it. 8 KB of the shell's budget, until the brand kit's vector file replaces the PNG.
import logo from '../../../brand/nucleate/nucleate-logo-black.png?inline';
import { text } from './text';

/** Signing in arrives with story 2.1. Until then the form answers honestly and sends nothing. */
export function SignInScreen() {
  const [asked, setAsked] = useState(false);

  return (
    // The padding above is the logotype's clear space: its own height, however short the window.
    <main className="grid min-h-dvh place-content-center justify-items-center gap-12 px-4 py-8">
      <img
        src={logo}
        alt={text.logo}
        width={727}
        height={101}
        decoding="sync" // drawn in the same frame as the card, not when the browser gets round to it
        className="h-8 w-auto"
      />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setAsked(true);
        }}
        className="grid w-[min(100vw-2rem,27.5rem)] gap-4 rounded-card bg-surface p-5 shadow-card sm:p-8"
      >
        <div className="mb-2 grid gap-2 sm:mb-4">
          <h1 className="text-title sm:text-title-lg">{text.signIn.title}</h1>
          <p className="text-body-sm text-ink-soft">{text.signIn.notSwitchedOn}</p>
        </div>
        <label className="grid gap-2 text-body-sm">
          {text.signIn.email}
          <input
            type="email"
            name="email"
            autoComplete="email"
            className="h-13 rounded-field border border-line-strong px-4 text-body"
          />
        </label>
        <button
          type="submit"
          className="h-13 cursor-pointer rounded-control bg-ink px-6 text-body text-surface transition-transform duration-fast ease-brand motion-safe:active:scale-[0.98]"
        >
          {text.signIn.send}
        </button>
        {/* The answer is one line at every width, and its line is always there, so nothing moves when it appears. */}
        <p role="status" className="min-h-lh text-body-sm">
          {asked && text.signIn.nothingSent}
        </p>
      </form>
    </main>
  );
}
