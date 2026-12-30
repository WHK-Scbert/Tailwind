// Interface text of the course pages, per language. Shared with client components.
// When the app gains a language switch, these can move into the app-wide translation files.
import type { CourseLocale, Level } from "./types";

export interface CourseStrings {
  nav: string;
  eyebrow: string;
  title: string;
  intro: string;
  disclaimerTitle: string;
  disclaimer: string;
  level: Record<Level, string>;
  lessons: (n: number) => string;
  minutes: (n: number) => string;
  outcomes: string;
  syllabus: string;
  start: string;
  allCourses: string;
  lessonOf: (n: number, total: number) => string;
  goals: string;
  terms: string;
  tryIt: string;
  open: Record<"chart" | "portfolio", string>;
  quiz: string;
  check: string;
  correct: string;
  wrong: string;
  score: (right: number, total: number) => string;
  takeaway: string;
  prev: string;
  next: string;
  finish: string;
  done: string;
  progress: (done: number, total: number) => string;
  notTranslated: string;
}

const th: CourseStrings = {
  nav: "Courses",
  eyebrow: "Tailwind Academy",
  title: "คอร์สเรียน",
  intro: "เรียนรู้ทฤษฎีการลงทุนในหุ้นตั้งแต่พื้นฐาน การอ่านกราฟ ไปจนถึงอินดิเคเตอร์ทางเทคนิค แล้วฝึกกับเครื่องมือของ Tailwind ในทุกบท",
  disclaimerTitle: "เพื่อการศึกษาเท่านั้น",
  disclaimer:
    "เนื้อหานี้มีไว้เพื่อการศึกษาเท่านั้น ไม่ใช่คำแนะนำการลงทุน และไม่ใช่การชักชวนให้ซื้อหรือขายหลักทรัพย์ใด ๆ ตัวอย่างหุ้นในบทเรียนใช้เพื่ออธิบายแนวคิดเท่านั้น การลงทุนมีความเสี่ยง ผลในอดีตไม่ได้รับประกันผลในอนาคต ก่อนตัดสินใจลงทุนควรศึกษาข้อมูลด้วยตนเองหรือปรึกษาผู้แนะนำการลงทุนที่ได้รับใบอนุญาตจากสำนักงาน ก.ล.ต.",
  level: { beginner: "ผู้เริ่มต้น", intermediate: "ระดับกลาง" },
  lessons: (n) => `${n} บทเรียน`,
  minutes: (n) => `${n} นาที`,
  outcomes: "เรียนจบแล้วคุณจะ",
  syllabus: "เนื้อหาในคอร์ส",
  start: "เริ่มเรียน",
  allCourses: "คอร์สทั้งหมด",
  lessonOf: (n, total) => `บทที่ ${n} จาก ${total}`,
  goals: "เป้าหมายของบทนี้",
  terms: "คำศัพท์สำคัญ",
  tryIt: "ลองใน Tailwind",
  open: { chart: "เปิดหน้า Chart", portfolio: "เปิดหน้า Portfolio" },
  quiz: "แบบทดสอบท้ายบท",
  check: "ตรวจคำตอบ",
  correct: "ถูกต้อง",
  wrong: "ยังไม่ถูก",
  score: (right, total) => `ถูก ${right} จาก ${total} ข้อ`,
  takeaway: "สรุปสั้น ๆ",
  prev: "บทก่อนหน้า",
  next: "บทถัดไป",
  finish: "กลับไปหน้าคอร์ส",
  done: "เรียนแล้ว",
  progress: (done, total) => `เรียนแล้ว ${done} จาก ${total} บท`,
  notTranslated: "",
};

const en: CourseStrings = {
  nav: "Courses",
  eyebrow: "Tailwind Academy",
  title: "Courses",
  intro: "Learn how stocks work, how to read a price chart and what technical indicators measure, with a hands-on exercise in Tailwind in every lesson.",
  disclaimerTitle: "Education only",
  disclaimer:
    "This content is for education only. It is not investment advice and not a recommendation to buy or sell any security. Stocks named in lessons only illustrate an idea. Investing carries risk, and past results do not guarantee future results.",
  level: { beginner: "Beginner", intermediate: "Intermediate" },
  lessons: (n) => `${n} lessons`,
  minutes: (n) => `${n} min`,
  outcomes: "By the end you will",
  syllabus: "Syllabus",
  start: "Start the course",
  allCourses: "All courses",
  lessonOf: (n, total) => `Lesson ${n} of ${total}`,
  goals: "In this lesson",
  terms: "Key terms",
  tryIt: "Try it in Tailwind",
  open: { chart: "Open the Chart", portfolio: "Open Portfolio" },
  quiz: "Quiz",
  check: "Check answers",
  correct: "Correct",
  wrong: "Not quite",
  score: (right, total) => `${right} of ${total} right`,
  takeaway: "Takeaway",
  prev: "Previous lesson",
  next: "Next lesson",
  finish: "Back to the course",
  done: "Done",
  progress: (done, total) => `${done} of ${total} lessons done`,
  notTranslated: "This course is in Thai for now. An English version is coming.",
};

const STRINGS: Record<CourseLocale, CourseStrings> = { th, en, zh: en };

export function courseStrings(locale: CourseLocale): CourseStrings {
  return STRINGS[locale];
}
