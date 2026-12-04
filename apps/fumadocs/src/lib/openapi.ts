import { createOpenAPI } from "fumadocs-openapi/server";

/**
 * The public REST API's OpenAPI 3.1 document, hand-written from the Hono
 * routes in packages/api (no generator exists in the server), and its schema
 * id: the generated reference pages name it in `<APIPage document="..." />`.
 * Admin and internal routes are left out on purpose.
 */
export const OPENAPI_DOCUMENT = "./openapi/updatenight-public.json";

/**
 * Render-time OpenAPI server. Kept free of UI imports so `source.ts` can use
 * its `loaderPlugin()` (the method badges in the sidebar). The `<APIPage />`
 * renderer lives in `@/components/api-page`.
 */
export const openapi = createOpenAPI({
  input: [OPENAPI_DOCUMENT],
});
