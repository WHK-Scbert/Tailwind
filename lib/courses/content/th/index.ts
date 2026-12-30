import type { CourseContent } from "../../types";
import { basics } from "./basics";
import { charts } from "./charts";
import { indicators } from "./indicators";

/** All course text in Thai, by course slug (see lib/courses/catalog.ts). */
export const th: CourseContent = {
  "stock-market-basics": basics,
  "reading-price-charts": charts,
  "technical-indicators": indicators,
};
