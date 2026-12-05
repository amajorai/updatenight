import { appName, appUrl, docsRoute, docsSiteUrl } from "./shared";

export type JsonLdValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | JsonLdData
  | JsonLdValue[];

export interface JsonLdData {
  [key: string]: JsonLdValue;
}

export interface JsonLdPage {
  /** Root-relative page address, as `page.url`. */
  path: string;
  title: string;
  description?: string;
  /** Root-relative share picture address. */
  image: string;
  lastModified?: Date;
}

/**
 * A docs page as schema.org data: Update Night, the docs site, the page as a
 * TechArticle (dateModified from Git when known) and its breadcrumb.
 */
export function docsPageJsonLd(
  page: JsonLdPage,
  origin = docsSiteUrl,
): JsonLdData {
  const organizationId = `${appUrl}/#organization`;
  const websiteId = `${origin}/#website`;
  const pageUrl = `${origin}${page.path}`;

  const article: JsonLdData = {
    "@id": `${pageUrl}#article`,
    "@type": "TechArticle",
    author: { "@id": organizationId },
    description: page.description,
    headline: page.title,
    image: [`${origin}${page.image}`],
    inLanguage: "en",
    isPartOf: { "@id": websiteId },
    mainEntityOfPage: pageUrl,
    publisher: { "@id": organizationId },
    url: pageUrl,
  };
  if (page.lastModified) {
    article.dateModified = page.lastModified.toISOString();
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@id": organizationId,
        "@type": "Organization",
        name: appName,
        url: `${appUrl}/`,
      },
      {
        "@id": websiteId,
        "@type": "WebSite",
        name: `${appName} docs`,
        publisher: { "@id": organizationId },
        url: `${origin}/`,
      },
      article,
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            item: `${origin}/`,
            name: "Home",
            position: 1,
          },
          {
            "@type": "ListItem",
            item: `${origin}${docsRoute}`,
            name: "Docs",
            position: 2,
          },
          { "@type": "ListItem", item: pageUrl, name: page.title, position: 3 },
        ],
      },
    ],
  };
}
