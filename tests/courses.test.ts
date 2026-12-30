import { describe, expect, it } from "vitest";
import { COURSES, availableLocales, courseStrings, getCourse, getLesson, listCourses } from "@/lib/courses";
import { th } from "@/lib/courses/content/th";
import type { CourseContent } from "@/lib/courses";

const CONTENT: Record<string, CourseContent> = { th };

describe("courses", () => {
  it("has three courses with six lessons each", () => {
    expect(COURSES.map((c) => c.slug)).toEqual(["stock-market-basics", "reading-price-charts", "technical-indicators"]);
    for (const c of COURSES) expect(c.lessons).toHaveLength(6);
  });

  it("has text for every course and lesson in every written language, and nothing extra", () => {
    expect(availableLocales()).toContain("th");
    for (const [locale, content] of Object.entries(CONTENT)) {
      expect(Object.keys(content).sort(), locale).toEqual(COURSES.map((c) => c.slug).sort());
      for (const c of COURSES) {
        expect(Object.keys(content[c.slug].lessons).sort(), `${locale}/${c.slug}`).toEqual(c.lessons.map((l) => l.slug).sort());
      }
    }
  });

  it("gives every lesson goals, sections, terms, an exercise, a quiz with valid answers and a takeaway", () => {
    for (const content of Object.values(CONTENT)) {
      for (const course of Object.values(content)) {
        for (const [slug, l] of Object.entries(course.lessons)) {
          expect(l.goals.length, slug).toBeGreaterThan(0);
          expect(l.sections.length, slug).toBeGreaterThanOrEqual(3);
          expect(l.terms.length, slug).toBeGreaterThan(0);
          expect(l.tryIt.steps.length, slug).toBeGreaterThan(0);
          expect(l.quiz.length, slug).toBe(3);
          for (const q of l.quiz) {
            expect(q.answer, `${slug}: ${q.q}`).toBeGreaterThanOrEqual(0);
            expect(q.answer, `${slug}: ${q.q}`).toBeLessThan(q.options.length);
          }
          expect(l.takeaway, slug).not.toBe("");
        }
      }
    }
  });

  it("finds lessons with their neighbours and refuses unknown slugs", () => {
    const first = getLesson("reading-price-charts", "trends-and-structure");
    expect(first?.prev).toBeNull();
    expect(first?.next?.slug).toBe("support-and-resistance");
    expect(getLesson("reading-price-charts", "fibonacci-retracement")?.text.title).toBe("Fibonacci retracement");
    expect(getLesson("reading-price-charts", "nope")).toBeNull();
    expect(getCourse("nope")).toBeNull();
  });

  it("falls back to Thai for a language not written yet", () => {
    expect(listCourses("zh")[0].locale).toBe("th");
  });

  it("shows the education-only disclaimer in every language", () => {
    for (const locale of ["th", "en", "zh"] as const) {
      expect(courseStrings(locale).disclaimer.length).toBeGreaterThan(50);
    }
    expect(courseStrings("th").disclaimer).toContain("ไม่ใช่คำแนะนำการลงทุน");
  });

  it("links exercises only to pages that exist", () => {
    for (const c of COURSES) for (const l of c.lessons) expect(l.tool.href).toMatch(/^\/($|chart\/[A-Z]+$)/);
  });
});
