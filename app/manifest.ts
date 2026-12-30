// Web app manifest, so Tailwind can be added to a phone's Home Screen. iPhone and iPad only
// deliver push messages to a site opened from the Home Screen.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tailwind",
    short_name: "Tailwind",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
