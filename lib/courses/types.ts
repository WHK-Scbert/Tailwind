// Course content types. Shared with client components, so this file must not import server code.
//
// Lesson text is stored per language: one file per language under lib/courses/content/.
// The course outline (ids, order, which Tailwind tools a lesson uses) is in lib/courses/catalog.ts
// and is the same for every language. Adding English or Chinese means writing content/en.ts or
// content/zh.ts with the same shape; no page has to change.

export const COURSE_LOCALES = ["th", "en", "zh"] as const;
export type CourseLocale = (typeof COURSE_LOCALES)[number];

/** A block of lesson text. Paragraphs are plain text; `**bold**` is the only markup. */
export type Block =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  | { kind: "note"; text: string; tone?: "info" | "warn" }
  /** A formula or worked calculation, shown in a monospace box. */
  | { kind: "calc"; lines: string[] };

export interface LessonSection {
  heading: string;
  blocks: Block[];
}

export interface QuizQuestion {
  q: string;
  options: string[];
  /** Index into options of the right answer. */
  answer: number;
  why: string;
}

/** The text of one lesson in one language. */
export interface LessonText {
  title: string;
  summary: string;
  goals: string[];
  sections: LessonSection[];
  terms: { term: string; meaning: string }[];
  /** Steps of the "Try it in Tailwind" exercise. */
  tryIt: { intro: string; steps: string[] };
  quiz: QuizQuestion[];
  takeaway: string;
}

export interface CourseText {
  title: string;
  tagline: string;
  description: string;
  /** What the student will be able to do at the end. */
  outcomes: string[];
  lessons: Record<string, LessonText>;
}

/** All course text in one language, by course slug. */
export type CourseContent = Record<string, CourseText>;

export type Level = "beginner" | "intermediate";

/** A link a lesson's exercise opens, with the English label of the screen. */
export interface ToolLink {
  href: string;
  /** Key into the UI strings (lib/courses/strings.ts). */
  label: "chart" | "portfolio";
}

export interface LessonOutline {
  slug: string;
  minutes: number;
  tool: ToolLink;
}

export interface CourseOutline {
  slug: string;
  level: Level;
  /** Accent colour for the course card, a CSS variable. */
  tone: string;
  lessons: LessonOutline[];
}
