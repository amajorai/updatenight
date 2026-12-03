import { McpServer } from "@modelcontextprotocol/server";
import { createFromSource } from "fumadocs-core/search/server";
import { z } from "zod";

import { docsRoute } from "@/lib/shared";
import { getLLMText, source } from "@/lib/source";

/**
 * A read-only MCP server over the Update Night docs, served at `/mcp`. It only
 * reads the built docs tree (the same `source` and `getLLMText` as the
 * `/llms*.txt` routes): no API calls, no model, no keys, no state.
 */

// Bounds the work one tools/call can cause while its arguments are validated
// (GHSA-46jr-4wx8-v453).
const MAX_TOOL_INPUT_ELEMENTS = 100;

const READ_ONLY = {
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
  readOnlyHint: true,
} as const;

// The same index as /api/search.
const search = createFromSource(source, { language: "english" });

function stripHighlights(text: string): string {
  return text.replace(/<\/?mark>/g, "");
}

function text(value: string, isError = false) {
  return {
    content: [{ type: "text" as const, text: value }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Accept a page as a full URL, a `/docs/...` path or bare slugs such as
 * `cli/install`.
 */
export function resolveDocsPage(input: string) {
  let href = input.trim();
  try {
    href = new URL(href).pathname;
  } catch {
    // Not a full URL: a path or slugs.
  }
  const parts = href.split(/[?#]/)[0].split("/").filter(Boolean);
  if (`/${parts[0]}` === docsRoute) parts.shift();
  return source.getPage(parts);
}

/** Build a fresh docs MCP server for one HTTP exchange. */
export function createDocsServer(): McpServer {
  const server = new McpServer(
    { name: "updatenight-docs", version: "1.0.0" },
    { maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS },
  );

  server.registerTool(
    "docs_search",
    {
      description: "Search the Update Night documentation.",
      annotations: READ_ONLY,
      inputSchema: z.object({
        query: z
          .string()
          .min(1)
          .max(500)
          .describe("What to look for, e.g. 'install cli' or 'self-hosting'."),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("Most results to return (default 8)."),
      }),
    },
    async ({ query, limit }) => {
      const results = await search.search(query, { limit: limit ?? 8 });
      if (results.length === 0) return text(`No results for '${query}'.`);
      const lines = results.map((result) => {
        const crumbs = (result.breadcrumbs ?? []).map(stripHighlights);
        const trail = crumbs.length > 0 ? `${crumbs.join(" / ")}: ` : "";
        return `- ${trail}${stripHighlights(result.content)} (${result.url})`;
      });
      return text(
        `Docs search results for '${query}':\n${lines.join("\n")}\n\nUse docs_get_page with a result's path to read the whole page.`,
      );
    },
  );

  server.registerTool(
    "docs_get_page",
    {
      description: "Read one Update Night documentation page as Markdown.",
      annotations: READ_ONLY,
      inputSchema: z.object({
        path: z
          .string()
          .min(1)
          .max(500)
          .describe(
            "The page: a URL, a path such as '/docs/cli', or slugs such as 'cli'.",
          ),
      }),
    },
    async ({ path }) => {
      const page = resolveDocsPage(path);
      if (!page) return text(`Page not found: ${path}`, true);
      return text(await getLLMText(page));
    },
  );

  server.registerTool(
    "docs_index",
    {
      description: "List the pages of the Update Night documentation.",
      annotations: READ_ONLY,
      inputSchema: z.object({}),
    },
    async () => {
      const lines = source
        .getPages()
        .sort((a, b) => a.url.localeCompare(b.url))
        .map(
          (page) =>
            `- ${page.data.title} (${page.url})${page.data.description ? `: ${page.data.description}` : ""}`,
        );
      return text(
        `Update Night documentation pages (${lines.length}):\n${lines.join("\n")}`,
      );
    },
  );

  return server;
}
