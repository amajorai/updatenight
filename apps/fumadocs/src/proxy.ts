import { isMarkdownPreferred, rewritePath } from "fumadocs-core/negotiation";
import { type NextRequest, NextResponse } from "next/server";

import { docsContentRoute, docsRoute } from "@/lib/shared";

// Next.js only runs a proxy that sits next to the app directory, so this file
// lives in src/ (the app is src/app). At the package root it was never built
// in, and /docs/<page>.md and Accept: text/markdown got a 404 and HTML.

const { rewrite: rewriteDocs } = rewritePath(
  `${docsRoute}{/*path}`,
  `${docsContentRoute}{/*path}/content.md`,
);
const { rewrite: rewriteSuffix } = rewritePath(
  `${docsRoute}{/*path}.md`,
  `${docsContentRoute}{/*path}/content.md`,
);

export default function proxy(request: NextRequest) {
  const result = rewriteSuffix(request.nextUrl.pathname);
  if (result) {
    return NextResponse.rewrite(new URL(result, request.nextUrl));
  }

  // A docs page answers HTML or Markdown by the Accept header, so caches must
  // keep the two apart.
  const negotiated = rewriteDocs(request.nextUrl.pathname);
  if (negotiated && isMarkdownPreferred(request)) {
    const response = NextResponse.rewrite(new URL(negotiated, request.nextUrl));
    response.headers.set("Vary", "Accept");
    return response;
  }

  const response = NextResponse.next();
  if (negotiated) response.headers.set("Vary", "Accept");
  return response;
}
