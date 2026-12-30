// Renders lesson text. The only markup in lesson strings is **bold**.
import type { Block } from "@/lib/courses";

export function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i} className="font-semibold" style={{ color: "var(--text)" }}>{p}</strong> : p))}</>;
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "p":
            return (
              <p key={i} className="leading-relaxed text-fg2">
                <Rich text={b.text} />
              </p>
            );
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={i} className={`space-y-1.5 pl-5 leading-relaxed text-fg2 ${b.ordered ? "list-decimal" : "list-disc"}`}>
                {b.items.map((it, j) => (
                  <li key={j}>
                    <Rich text={it} />
                  </li>
                ))}
              </Tag>
            );
          }
          case "note":
            return (
              <div key={i} className="rounded-xl border px-4 py-3 text-sm leading-relaxed" style={{ borderColor: b.tone === "warn" ? "var(--warn)" : "var(--accent)", background: "color-mix(in oklab, " + (b.tone === "warn" ? "var(--warn)" : "var(--accent)") + " 8%, transparent)" }}>
                <Rich text={b.text} />
              </div>
            );
          case "calc":
            return (
              <pre key={i} className="overflow-x-auto rounded-xl border border-hair bg-fg/5 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap" style={{ fontFamily: "var(--font-mono)" }}>
                {b.lines.join("\n")}
              </pre>
            );
        }
      })}
    </div>
  );
}

export function Disclaimer({ title, text }: { title: string; text: string }) {
  return (
    <aside className="rounded-xl border px-4 py-3 text-xs leading-relaxed text-fg2" style={{ borderColor: "var(--warn)" }} role="note" aria-label={title}>
      <strong className="mr-1 font-semibold" style={{ color: "var(--warn)" }}>
        {title}
      </strong>
      {text}
    </aside>
  );
}
