"use client";
// Lesson progress, kept in this browser only. Nothing about it is sent to the server.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { courseStrings } from "@/lib/courses/strings";
import type { CourseLocale } from "@/lib/courses/types";

const KEY = "tw-course-progress";
const EVENT = "tw-course-progress";

function parse(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const read = () => parse(localStorage.getItem(KEY) ?? "[]");

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Lesson ids ("course/lesson") marked done. Empty on the server and on the first render. */
function useDone(): Set<string> {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "[]", () => "[]");
  return useMemo(() => new Set(parse(raw)), [raw]);
}

export function markDone(id: string) {
  const done = new Set(read());
  done.add(id);
  localStorage.setItem(KEY, JSON.stringify([...done]));
  window.dispatchEvent(new Event(EVENT));
}

/** "2 of 6 lessons done", with a bar. Hidden until something is done. */
export function CourseProgress({ course, lessons, locale }: { course: string; lessons: string[]; locale: CourseLocale }) {
  const done = useDone();
  const n = lessons.filter((l) => done.has(`${course}/${l}`)).length;
  if (!n) return null;
  return (
    <div className="space-y-1.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-fg/10">
        <div className="h-full rounded-full" style={{ width: `${(n / lessons.length) * 100}%`, background: "var(--pos-mid)" }} />
      </div>
      <p className="text-xs text-fg3">{courseStrings(locale).progress(n, lessons.length)}</p>
    </div>
  );
}

/** A tick beside a lesson in the syllabus once it is done. */
export function DoneTick({ id, label }: { id: string; label: string }) {
  const done = useDone();
  if (!done.has(id)) return null;
  return (
    <span className="pill" style={{ "--tone": "var(--pos-mid)" } as React.CSSProperties}>
      ✓ {label}
    </span>
  );
}

/** Marks the lesson done when the reader reaches the bottom of it. */
export function MarkDoneOnView({ id }: { id: string }) {
  useEffect(() => {
    const el = document.getElementById("lesson-end");
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        markDone(id);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [id]);
  return <div id="lesson-end" aria-hidden />;
}
