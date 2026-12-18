"use client";
// Shows a control's name after the mouse has rested on it for two seconds.
// Works for every button and link under `root` that has a `title`; the title is held back
// while the mouse is over the control, so the browser's own tooltip does not show as well.
import { useEffect, useState, type RefObject } from "react";

const DELAY_MS = 2000;

interface Tip {
  text: string;
  x: number;
  y: number;
  side: "right" | "below";
}

export function HoverName({ root }: { root: RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLElement | null = null;

    const leave = () => {
      clearTimeout(timer);
      if (current) {
        const held = current.dataset.hoverName;
        if (held && !current.title) current.title = held;
        delete current.dataset.hoverName;
      }
      current = null;
      setTip(null);
    };

    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = (e.target as Element | null)?.closest<HTMLElement>("button[title], a[title], button[data-hover-name], a[data-hover-name]");
      if (target === current) return;
      leave();
      if (!target || !el.contains(target)) return;
      const text = target.title;
      if (!text) return;
      current = target;
      target.dataset.hoverName = text;
      target.removeAttribute("title");
      timer = setTimeout(() => {
        if (current !== target || !target.isConnected) return;
        const r = target.getBoundingClientRect();
        // Tools in the narrow left-hand column get the name beside them; the rest get it underneath.
        const side = target.closest('[aria-orientation="vertical"]') ? "right" : "below";
        setTip(side === "right" ? { text, side, x: r.right + 8, y: r.top + r.height / 2 } : { text, side, x: r.left + r.width / 2, y: r.bottom + 6 });
      }, DELAY_MS);
    };

    el.addEventListener("pointerover", over);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerdown", leave);
    el.addEventListener("scroll", leave, true);
    el.addEventListener("keydown", leave);
    return () => {
      leave();
      el.removeEventListener("pointerover", over);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", leave);
      el.removeEventListener("scroll", leave, true);
      el.removeEventListener("keydown", leave);
    };
  }, [root]);

  if (!tip) return null;
  const width = typeof window === "undefined" ? 1200 : window.innerWidth;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 max-w-[260px] rounded-md border border-line bg-raised px-2 py-1 text-xs text-fg shadow-lg"
      style={
        tip.side === "right"
          ? { left: tip.x, top: tip.y, transform: "translateY(-50%)" }
          : { left: Math.min(Math.max(tip.x, 140), width - 140), top: tip.y, transform: "translateX(-50%)" }
      }
    >
      {tip.text}
    </div>
  );
}
