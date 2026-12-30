// Courses: education only. The text is static and in the repository; this page makes no
// database, provider or Claude calls.
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Disclaimer } from "@/components/courses/LessonText";
import { CourseProgress } from "@/components/courses/Progress";
import { courseStrings, listCourses } from "@/lib/courses";

export const metadata = { title: "Courses" };

export default function CoursesPage() {
  const courses = listCourses();
  const t = courseStrings(courses[0].locale);
  return (
    <div lang={courses[0].locale} className="space-y-8">
      <PageHeader eyebrow={t.eyebrow} title={t.title}>
        {t.intro}
      </PageHeader>

      <ol className="grid gap-4 md:grid-cols-3">
        {courses.map((c, i) => (
          <li key={c.outline.slug}>
            <Link href={`/courses/${c.outline.slug}`} className="card card-hover flex h-full flex-col gap-3 p-5">
              <div className="flex items-center gap-2 text-xs text-fg3">
                <span className="num grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold text-white" style={{ background: c.outline.tone }}>
                  {i + 1}
                </span>
                <span className="pill">{t.level[c.outline.level]}</span>
                <span>{t.lessons(c.outline.lessons.length)}</span>
                <span aria-hidden>·</span>
                <span>{t.minutes(c.minutes)}</span>
              </div>
              <h2 className="text-xl font-semibold tracking-tight" style={{ color: "var(--text)" }}>
                {c.text.title}
              </h2>
              <p className="flex-1 text-sm leading-relaxed text-fg2">{c.text.tagline}</p>
              <CourseProgress course={c.outline.slug} lessons={c.outline.lessons.map((l) => l.slug)} locale={c.locale} />
            </Link>
          </li>
        ))}
      </ol>

      <Disclaimer title={t.disclaimerTitle} text={t.disclaimer} />
    </div>
  );
}
