import type { GeneratedPageProps } from "fumadocs-openapi";

import { openapi } from "@/lib/openapi";
import { OpenAPIPage } from "./api-page.client";

/**
 * Server component for the `<APIPage />` of the generated API reference pages
 * (content/docs/api/reference). It loads the document on the server and hands
 * the client renderer the bundled schema.
 *
 * Kept out of `@/lib/openapi` so the UI is only pulled into the page render
 * path, never into `source.ts`.
 */
export async function APIPage(props: GeneratedPageProps) {
  const { bundled } = await openapi.getSchema(props.document);
  return (
    <OpenAPIPage
      {...props}
      payload={{ bundled, proxyUrl: openapi.options.proxyUrl }}
    />
  );
}
