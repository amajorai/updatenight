import { docs } from "collections/server";
import { loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/lucide-icons";

import { OPENAPI_DOCUMENT, openapi } from "./openapi";
import {
  parseEndpointOperations,
  renderReferenceMarkdown,
} from "./openapi-markdown";

import { docsContentRoute, docsImageRoute, docsRoute } from "./shared";

// See https://fumadocs.dev/docs/headless/source-api for more info
export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  // `openapi.loaderPlugin()` reads the `_openapi` front matter of the
  // generated reference pages (content/docs/api/reference): method badges.
  plugins: [lucideIconsPlugin(), openapi.loaderPlugin()],
});

export function getPageImage(page: (typeof source)["$inferPage"]) {
  const segments = [...page.slugs, "image.webp"];

  return {
    segments,
    url: `${docsImageRoute}/${segments.join("/")}`,
  };
}

export function getPageMarkdownUrl(page: (typeof source)["$inferPage"]) {
  const segments = [...page.slugs, "content.md"];

  return {
    segments,
    url: `${docsContentRoute}/${segments.join("/")}`,
  };
}

/**
 * A generated reference page's body is only the `<APIPage />` layout, so its
 * Markdown is the operations themselves, from the same OpenAPI document.
 */
async function referenceMarkdown(
  page: (typeof source)["$inferPage"],
): Promise<string | null> {
  if (!page.data._openapi) {
    return null;
  }
  const operations = parseEndpointOperations(await page.data.getText("raw"));
  try {
    const { bundled } = await openapi.getSchema(OPENAPI_DOCUMENT);
    return renderReferenceMarkdown(bundled, operations, page.data.description);
  } catch {
    return null;
  }
}

export async function getLLMText(page: (typeof source)["$inferPage"]) {
  const body =
    (await referenceMarkdown(page)) ?? (await page.data.getText("processed"));

  return `# ${page.data.title} (${page.url})

${body}`;
}
