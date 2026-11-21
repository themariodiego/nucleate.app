import type { ComponentProps } from 'react';

/** The white surface things sit on. `className` lays out what is inside; the look is not changed. */
export function Card({ className = '', ...rest }: ComponentProps<'div'>) {
  return <div className={`rounded-card bg-surface p-card shadow-card ${className}`} {...rest} />;
}
