import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ["", "/parser", "/dashboard", "/library", "/search", "/docs"];

  return routes.map((route) => ({
    url: `http://127.0.0.1:8501${route}`,
    lastModified: new Date(),
    changeFrequency: "monthly",
    priority: route === "" ? 1 : 0.8,
  }));
}
