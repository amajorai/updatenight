import { createMcpHandler } from "@modelcontextprotocol/server";

import { createDocsServer } from "@/lib/docs-mcp";

/**
 * Stateless, read-only MCP over HTTP for the docs. Each exchange builds its
 * own server and keeps no session, so it needs no auth or storage.
 */
const handler = createMcpHandler(() => createDocsServer(), {
  legacy: "stateless",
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
