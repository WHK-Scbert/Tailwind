// robots.txt: crawl the public pages, skip the API and the signed-in pages, and point to the sitemap.
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await siteUrl();
  return {
    rules: { userAgent: "*", allow: ["/", "/stock/", "/plans"], disallow: ["/api/", "/login", "/signup", "/settings", "/holdings", "/team", "/radar", "/chart"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
