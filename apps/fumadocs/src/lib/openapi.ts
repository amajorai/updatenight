import { createOpenAPI } from "fumadocs-openapi/server";

import { updatenightPublicApi } from "./openapi-document";

/**
 * Schema id of the public REST API's OpenAPI document (see
 * `openapi-document.ts`): the generated reference pages name it in
 * `<APIPage document="..." />`.
 */
export const OPENAPI_DOCUMENT = "updatenight-public";

/**
 * Render-time OpenAPI server. Kept free of UI imports so `source.ts` can use
 * its `loaderPlugin()` (the method badges in the sidebar). The `<APIPage />`
 * renderer lives in `@/components/api-page`.
 */
export const openapi = createOpenAPI({
  input: { [OPENAPI_DOCUMENT]: updatenightPublicApi },
});
