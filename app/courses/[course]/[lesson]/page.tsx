// One lesson: goals, the reading, key terms, a Tailwind exercise, a quiz and a takeaway.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Blocks, Disclaimer, Rich } from "@/components/courses/LessonText";
import { MarkDoneOnView } from "@/components/courses/Progress";
import { Quiz } from "@/components/courses/Quiz";
import { courseStrings, getLesson } from "@/lib/courses";

type Params = Promise<{ course: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }) {
  const { course, lesson } = await params;
  const v = getLesson(course, lesson);
  return { title: v ? `${v.text.title} · ${v.course.text.title}` : "Courses" };
}

export default async function LessonPage({ params }: { params: Params }) {
  const { course: courseSlug, lesson: lessonSlug } = await params;
  const v = getLesson(courseSlug, lessonSlug);
  if (!v) notFound();
  const { course, outline, text, index, prev, next } = v;
  const t = courseStrings(course.locale);
  const base = `/courses/${course.outline.slug}`;
  const total = course.outline.lessons.length;

  return (
    <article lang={course.locale} className="mx-auto max-w-3xl space-y-8">
      <nav className="flex flex-wrap items-center gap-x-2 text-sm text-fg3" aria-label="Breadcrumb">
        <Link href="/courses" className="hover:text-fg">
          {t.title}
        </Link>
        <span aria-hidden>/</span>
        <Link href={base} className="hover:text-fg">
          {course.text.title}
        </Link>
      </nav>

      <header>
        <p className="eyebrow">
          {t.lessonOf(index + 1, total)} · {t.minutes(outline.minutes)}
        </p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight sm:text-4xl">{text.title}</h1>
        <p className="mt-2 text-fg2">{text.summary}</p>
      </header>

      <section aria-labelledby="goals-h" className="card p-5">
        <h2 id="goals-h" className="mb-2 text-sm font-semibold tracking-tight">
          {t.goals}
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-fg2">
          {text.goals.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </section>

      {text.sections.map((s, i) => (
        <section key={i} aria-labelledby={`s${i}-h`}>
          <h2 id={`s${i}-h`} className="mb-3 text-xl font-semibold tracking-tight">
            {s.heading}
          </h2>
          <Blocks blocks={s.blocks} />
        </section>
      ))}

      <section aria-labelledby="terms-h">
        <h2 id="terms-h" className="mb-3 text-xl font-semibold tracking-tight">
          {t.terms}
        </h2>
        <dl className="card divide-y divide-hair p-1">
          {text.terms.map((term) => (
            <div key={term.term} className="grid gap-1 px-4 py-2.5 text-sm sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4">
              <dt className="font-semibold">{term.term}</dt>
              <dd className="text-fg2">{term.meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="try-h" className="card space-y-3 p-5" style={{ borderColor: "var(--accent)" }}>
        <h2 id="try-h" className="text-xl font-semibold tracking-tight">
          {t.tryIt}
        </h2>
        <p className="text-sm text-fg2">{text.tryIt.intro}</p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-fg2">
          {text.tryIt.steps.map((s) => (
            <li key={s}>
              <Rich text={s} />
            </li>
          ))}
        </ol>
        <Link href={outline.tool.href} target="_blank" className="btn">
          {t.open[outline.tool.label]} ↗
        </Link>
      </section>

      <section aria-labelledby="quiz-h">
        <h2 id="quiz-h" className="mb-3 text-xl font-semibold tracking-tight">
          {t.quiz}
        </h2>
        <Quiz questions={text.quiz} locale={course.locale} />
      </section>

      <section aria-labelledby="take-h" className="rounded-xl px-5 py-4" style={{ background: "color-mix(in oklab, var(--accent) 10%, transparent)" }}>
        <h2 id="take-h" className="eyebrow">
          {t.takeaway}
        </h2>
        <p className="mt-1.5 text-lg font-medium leading-relaxed">{text.takeaway}</p>
      </section>

      <MarkDoneOnView id={`${course.outline.slug}/${outline.slug}`} />

      <nav className="flex flex-wrap justify-between gap-3 border-t border-hair pt-5" aria-label="Lessons">
        {prev ? (
          <Link href={`${base}/${prev.slug}`} className="btn btn-ghost">
            ← {t.prev}: {course.text.lessons[prev.slug].title}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`${base}/${next.slug}`} className="btn btn-primary">
            {t.next}: {course.text.lessons[next.slug].title} →
          </Link>
        ) : (
          <Link href={base} className="btn btn-primary">
            {t.finish}
          </Link>
        )}
      </nav>

      <Disclaimer title={t.disclaimerTitle} text={t.disclaimer} />
    </article>
  );
}
