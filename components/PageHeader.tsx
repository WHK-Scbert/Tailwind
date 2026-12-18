export function PageHeader({ eyebrow, title, children, action }: { eyebrow?: string; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {children && <div className="mt-2 max-w-2xl text-sm leading-relaxed text-fg2">{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** Heading row for a block on a page: small label on the left, optional controls on the right. */
export function SectionHead({ id, title, hint, children }: { id?: string; title: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div className="flex items-baseline gap-3">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {hint && <span className="hidden text-xs text-fg3 sm:inline">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
