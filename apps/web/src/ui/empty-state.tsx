/**
 * What a list says while it holds nothing: a small still cluster of spheres, and one line on what
 * will appear here. The spheres are decoration and hidden from screen readers.
 */
export function EmptyState({ children }: { children: string }) {
  return (
    <div className="grid justify-items-center gap-12 py-8 text-center">
      <div aria-hidden className="flex items-end">
        <span className="size-24 rounded-control bg-accent-tint" />
        <span className="-ml-8 size-32 rounded-control bg-blue-tint mix-blend-multiply" />
        <span className="-ml-4 size-16 rounded-control bg-purple-tint mix-blend-multiply" />
      </div>
      <p className="text-body-sm break-words text-ink-soft">{children}</p>
    </div>
  );
}
