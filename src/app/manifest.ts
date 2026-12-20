import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Field Service Lite",
    short_name: "Field Service",
    start_url: "/jobs",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#047857",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
