// sitemap.xml: the front page, the plans page and every public stock page. Database only.
import type { MetadataRoute } from "next";
import { publicTickers } from "@/lib/publicStock";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteUrl();
  const stocks = await publicTickers().catch(() => []);
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/plans`, changeFrequency: "monthly", priority: 0.6 },
    ...stocks.map((s) => ({
      url: `${base}/stock/${encodeURIComponent(s.ticker)}`,
      lastModified: s.updated ?? undefined,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
  ];
}
