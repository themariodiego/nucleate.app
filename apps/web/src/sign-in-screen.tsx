import { useState } from 'react';
import logo from '../../../brand/nucleate/nucleate-logo-black.png';
import { text } from './text';

/** Signing in arrives with story 2.1. Until then the form answers honestly and sends nothing. */
export function SignInScreen() {
  const [asked, setAsked] = useState(false);

  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-12 bg-canvas p-4">
      <img src={logo} alt={text.logo} width={727} height={101} className="h-8 w-auto" />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setAsked(true);
        }}
        className="grid w-[min(100vw-2rem,27.5rem)] gap-4 rounded-card bg-surface p-5 shadow-card sm:p-8"
      >
        <h1 className="mb-2 text-title sm:mb-4 sm:text-title-lg">{text.signIn.title}</h1>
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
        <p role="status" className="min-h-[2lh] text-body-sm text-balance text-ink-soft">
          {asked ? text.signIn.nothingSent : text.signIn.notSwitchedOn}
        </p>
      </form>
    </main>
  );
}
