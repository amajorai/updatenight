import { describe, expect, it } from "bun:test";

import { docsPageJsonLd } from "./json-ld";

const page = {
  description: "How the stack fits together.",
  image: "/og/docs/self-hosting/architecture/image.webp",
  path: "/docs/self-hosting/architecture",
  title: "Architecture",
};

function nodes(data: ReturnType<typeof docsPageJsonLd>) {
  return data["@graph"] as Array<Record<string, unknown>>;
}

describe("docsPageJsonLd", () => {
  it("describes the page as a TechArticle in the site graph, with its breadcrumb", () => {
    const graph = nodes(docsPageJsonLd(page, "https://docs.example.com"));
    expect(graph.map((node) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
      "TechArticle",
      "BreadcrumbList",
    ]);
    expect(graph[2]).toMatchObject({
      "@id": "https://docs.example.com/docs/self-hosting/architecture#article",
      headline: "Architecture",
      image: [
        "https://docs.example.com/og/docs/self-hosting/architecture/image.webp",
      ],
      isPartOf: { "@id": "https://docs.example.com/#website" },
    });
    expect(graph[2] && "dateModified" in graph[2]).toBe(false);
    const crumbs = graph[3]?.itemListElement as Array<Record<string, unknown>>;
    expect(crumbs.map((crumb) => crumb.item)).toEqual([
      "https://docs.example.com/",
      "https://docs.example.com/docs",
      "https://docs.example.com/docs/self-hosting/architecture",
    ]);
  });

  it("states the Git date of the last change when there is one", () => {
    const graph = nodes(
      docsPageJsonLd(
        { ...page, lastModified: new Date("2026-12-01T10:00:00Z") },
        "https://docs.example.com",
      ),
    );
    expect(graph[2]?.dateModified).toBe("2026-12-01T10:00:00.000Z");
  });
});
