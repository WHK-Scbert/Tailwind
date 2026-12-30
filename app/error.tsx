"use client";
import { useI18n } from "@/components/I18nProvider";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { d } = useI18n();
  return (
    <div role="alert" className="card p-6">
      <p className="font-medium" style={{ color: "var(--neg-pale)" }}>
        {d.errors.pageFailed}
      </p>
      <p className="mt-1 text-sm text-fg2">{error.message}</p>
      <button className="btn mt-3" onClick={reset}>
        {d.common.retry}
      </button>
    </div>
  );
}
