import { createMcpHandler } from "@modelcontextprotocol/server";

import { createDocsServer } from "@/src/docs/lib/docs-mcp";

// Anyone can POST here (GHSA-f897-62hf-6gxq): a body over 64 KiB is answered
// 413 before it is parsed. The tools take two short fields at most.
const MAX_REQUEST_BODY_BYTES = 64 * 1024;

/**
 * Stateless, read-only MCP over HTTP for the docs. Each exchange builds its
 * own server and keeps no session, so it needs no auth or storage.
 */
const handler = createMcpHandler(() => createDocsServer(), {
	legacy: "stateless",
	maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
});

export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
	return handler.fetch(request);
}

export function GET(request: Request): Promise<Response> {
	return handler.fetch(request);
}

export function DELETE(request: Request): Promise<Response> {
	return handler.fetch(request);
}
