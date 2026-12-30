"use client";
import { useState } from "react";
import { courseStrings } from "@/lib/courses/strings";
import type { CourseLocale, QuizQuestion } from "@/lib/courses/types";

/** End-of-lesson quiz. Answers are checked in the browser and kept nowhere. */
export function Quiz({ questions, locale }: { questions: QuizQuestion[]; locale: CourseLocale }) {
  const labels = courseStrings(locale);
  const [picked, setPicked] = useState<(number | null)[]>(() => questions.map(() => null));
  const [checked, setChecked] = useState(false);
  const right = questions.filter((q, i) => picked[i] === q.answer).length;

  return (
    <div className="space-y-5">
      {questions.map((q, i) => (
        <fieldset key={i} className="space-y-2">
          <legend className="mb-2 font-medium">
            {i + 1}. {q.q}
          </legend>
          {q.options.map((o, j) => {
            const on = picked[i] === j;
            const tone = checked && on ? (j === q.answer ? "var(--pos-mid)" : "var(--neg-mid)") : checked && j === q.answer ? "var(--pos-mid)" : on ? "var(--accent)" : undefined;
            return (
              <label key={j} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-hair px-3 py-2 text-sm text-fg2 transition-colors hover:text-fg" style={tone ? { borderColor: tone } : undefined}>
                <input
                  type="radio"
                  name={`q${i}`}
                  className="mt-1"
                  checked={on}
                  onChange={() => {
                    setChecked(false);
                    setPicked((p) => p.map((v, k) => (k === i ? j : v)));
                  }}
                />
                <span>{o}</span>
              </label>
            );
          })}
          {checked && picked[i] !== null && (
            <p className="text-sm leading-relaxed" role="status">
              <strong style={{ color: picked[i] === q.answer ? "var(--pos-mid)" : "var(--neg-mid)" }}>{picked[i] === q.answer ? labels.correct : labels.wrong}.</strong>{" "}
              <span className="text-fg2">{q.why}</span>
            </p>
          )}
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" onClick={() => setChecked(true)} disabled={picked.some((p) => p === null)}>
          {labels.check}
        </button>
        {checked && <span className="text-sm font-medium">{labels.score(right, questions.length)}</span>}
      </div>
    </div>
  );
}
