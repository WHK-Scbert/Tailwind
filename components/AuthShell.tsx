import { Logo } from "./Logo";

/** The centred card the sign-in and sign-up pages share. */
export function AuthShell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex min-h-[62vh] max-w-md flex-col justify-center py-6">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-4 h-72 w-[30rem] max-w-[100vw] -translate-x-1/2 rounded-full blur-3xl" style={{ background: "radial-gradient(closest-side, rgb(var(--glow) / 0.22), transparent)" }} />
      <div className="card rise relative p-6 sm:p-8">
        <Logo size={44} />
        <h1 className="serif mt-5 text-3xl">{title}</h1>
        <p className="mb-6 mt-1.5 text-sm text-fg2">{sub}</p>
        {children}
      </div>
    </div>
  );
}
