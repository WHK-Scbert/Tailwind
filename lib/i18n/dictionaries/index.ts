// Every language's strings. Pure: shared with client components.
import type { Locale } from "../config";
import { en, type Dictionary } from "./en";
import { th } from "./th";

export type { Dictionary };

export const DICTIONARIES: Record<Locale, Dictionary> = { en, th };

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale] ?? en;
}
