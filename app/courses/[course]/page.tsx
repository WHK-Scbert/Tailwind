// A course: what it teaches and its syllabus.
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { Disclaimer } from "@/components/courses/LessonText";
import { CourseProgress, DoneTick } from "@/components/courses/Progress";
import { COURSES, courseStrings, getCourse } from "@/lib/courses";

export async function generateMetadata({ params }: { params: Promise<{ course: string }> }) {
  const c = getCourse((await params).course);
  return { title: c ? c.text.title : "Courses" };
}

export default async function CoursePage({ params }: { params: Promise<{ course: string }> }) {
  const course = getCourse((await params).course);
  if (!course) notFound();
  const { outline, text } = course;
  const t = courseStrings(course.locale);
  const number = COURSES.findIndex((c) => c.slug === outline.slug) + 1;
  const first = outline.lessons[0];

  return (
    <div lang={course.locale} className="mx-auto max-w-3xl space-y-8">
      <Link href="/courses" className="text-sm text-fg3 hover:text-fg">
        ← {t.allCourses}
      </Link>
      <PageHeader eyebrow={`${t.eyebrow} · ${number}`} title={text.title}>
        <p>{text.description}</p>
        <p className="mt-3 flex flex-wrap gap-2 text-xs text-fg3">
          <span className="pill">{t.level[outline.level]}</span>
          <span className="pill">{t.lessons(outline.lessons.length)}</span>
          <span className="pill">{t.minutes(course.minutes)}</span>
        </p>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-4">
        <Link href={`/courses/${outline.slug}/${first.slug}`} className="btn btn-primary">
          {t.start}
        </Link>
        <div className="min-w-48 flex-1">
          <CourseProgress course={outline.slug} lessons={outline.lessons.map((l) => l.slug)} locale={course.locale} />
        </div>
      </div>

      <section aria-labelledby="outcomes-h" className="card p-5">
        <h2 id="outcomes-h" className="mb-3 text-lg font-semibold tracking-tight">
          {t.outcomes}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg2">
          {text.outcomes.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="syllabus-h">
        <h2 id="syllabus-h" className="mb-3 text-lg font-semibold tracking-tight">
          {t.syllabus}
        </h2>
        <ol className="space-y-2">
          {outline.lessons.map((l, i) => {
            const lt = text.lessons[l.slug];
            return (
              <li key={l.slug}>
                <Link href={`/courses/${outline.slug}/${l.slug}`} className="card card-hover flex items-start gap-4 p-4">
                  <span className="num grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold" style={{ background: "color-mix(in oklab, " + outline.tone + " 18%, transparent)", color: outline.tone }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold" style={{ color: "var(--text)" }}>
                        {lt.title}
                      </span>
                      <DoneTick id={`${outline.slug}/${l.slug}`} label={t.done} />
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-fg2">{lt.summary}</span>
                  </span>
                  <span className="shrink-0 text-xs text-fg3">{t.minutes(l.minutes)}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <Disclaimer title={t.disclaimerTitle} text={t.disclaimer} />
    </div>
  );
}
