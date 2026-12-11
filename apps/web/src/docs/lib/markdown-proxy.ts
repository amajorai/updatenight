import { isMarkdownPreferred, rewritePath } from "fumadocs-core/negotiation";
import { type NextRequest, NextResponse } from "next/server";

import { docsContentRoute, docsRoute } from "@/src/docs/lib/shared";

const { rewrite: rewriteDocs } = rewritePath(
	`${docsRoute}{/*path}`,
	`${docsContentRoute}{/*path}/content.md`
);
const { rewrite: rewriteSuffix } = rewritePath(
	`${docsRoute}{/*path}.md`,
	`${docsContentRoute}{/*path}/content.md`
);

/**
 * A docs page's Markdown copy: /docs/<page>.md, or a docs page asked for with
 * Accept: text/markdown, serves /llms.mdx/docs/<page>/content.md. Null for
 * every other request.
 */
export function docsMarkdownRewrite(request: NextRequest): NextResponse | null {
	const { pathname } = request.nextUrl;
	const result =
		rewriteSuffix(pathname) ||
		(isMarkdownPreferred(request) ? rewriteDocs(pathname) : false);
	return result ? NextResponse.rewrite(new URL(result, request.nextUrl)) : null;
}
