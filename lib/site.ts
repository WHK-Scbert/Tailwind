// The site's public address, for canonical links, the sitemap and robots.txt. Server only.
// SITE_URL wins (set it to the production domain); otherwise the address the request came in on.
import { headers } from "next/headers";

export async function siteUrl(): Promise<string> {
  const set = process.env.SITE_URL?.trim();
  if (set) return set.replace(/\/+$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  } catch {}
  return "http://localhost:3000";
}
