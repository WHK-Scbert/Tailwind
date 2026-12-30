// Course catalogue with its text in one language. Shared with client components: no server imports.
import { COURSES, findCourse } from "./catalog";
import { th } from "./content/th";
import type { CourseContent, CourseLocale, CourseOutline, CourseText, LessonOutline, LessonText } from "./types";

export * from "./types";
export { COURSES } from "./catalog";
export { courseStrings } from "./strings";

/** Languages with written course text. Add `en` and `zh` here as their files are written. */
const CONTENT: Partial<Record<CourseLocale, CourseContent>> = { th };

/** The language courses are taught in until the app has a language setting. */
export const DEFAULT_COURSE_LOCALE: CourseLocale = "th";

export function availableLocales(): CourseLocale[] {
  return Object.keys(CONTENT) as CourseLocale[];
}

/** Text in the asked language, or in Thai when that language is not written yet. */
function contentFor(locale: CourseLocale): { locale: CourseLocale; content: CourseContent } {
  const content = CONTENT[locale];
  return content ? { locale, content } : { locale: DEFAULT_COURSE_LOCALE, content: CONTENT[DEFAULT_COURSE_LOCALE]! };
}

export interface CourseView {
  outline: CourseOutline;
  text: CourseText;
  /** The language the text is actually in. */
  locale: CourseLocale;
  minutes: number;
}

export function listCourses(locale: CourseLocale = DEFAULT_COURSE_LOCALE): CourseView[] {
  const { locale: used, content } = contentFor(locale);
  return COURSES.map((outline) => ({ outline, text: content[outline.slug], locale: used, minutes: outline.lessons.reduce((s, l) => s + l.minutes, 0) }));
}

export function getCourse(slug: string, locale: CourseLocale = DEFAULT_COURSE_LOCALE): CourseView | null {
  const outline = findCourse(slug);
  if (!outline) return null;
  const { locale: used, content } = contentFor(locale);
  const text = content[slug];
  if (!text) return null;
  return { outline, text, locale: used, minutes: outline.lessons.reduce((s, l) => s + l.minutes, 0) };
}

export interface LessonView {
  course: CourseView;
  outline: LessonOutline;
  text: LessonText;
  index: number;
  prev: LessonOutline | null;
  next: LessonOutline | null;
}

export function getLesson(courseSlug: string, lessonSlug: string, locale: CourseLocale = DEFAULT_COURSE_LOCALE): LessonView | null {
  const course = getCourse(courseSlug, locale);
  if (!course) return null;
  const index = course.outline.lessons.findIndex((l) => l.slug === lessonSlug);
  const text = course.text.lessons[lessonSlug];
  if (index < 0 || !text) return null;
  const lessons = course.outline.lessons;
  return { course, outline: lessons[index], text, index, prev: lessons[index - 1] ?? null, next: lessons[index + 1] ?? null };
}
