import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";

import proxy from "./proxy";

const ORIGIN = "http://localhost:4000";

function run(pathname: string, accept?: string) {
  return proxy(
    new NextRequest(`${ORIGIN}${pathname}`, {
      headers: accept ? { Accept: accept } : undefined,
    }),
  );
}

describe("docs proxy", () => {
  test("a .md address serves the page's Markdown copy", () => {
    expect(
      run("/docs/self-hosting/architecture.md").headers.get(
        "x-middleware-rewrite",
      ),
    ).toBe(`${ORIGIN}/llms.mdx/docs/self-hosting/architecture/content.md`);
    expect(run("/docs.md").headers.get("x-middleware-rewrite")).toBe(
      `${ORIGIN}/llms.mdx/docs/content.md`,
    );
  });

  test("Accept: text/markdown on a docs page serves its Markdown copy", () => {
    const response = run("/docs/api/reference/news", "text/markdown");
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      `${ORIGIN}/llms.mdx/docs/api/reference/news/content.md`,
    );
    expect(response.headers.get("vary")).toBe("Accept");
  });

  test("a browser gets the HTML page, marked as varying by Accept", () => {
    const response = run(
      "/docs/api/reference/news",
      "text/html,application/xhtml+xml,*/*;q=0.8",
    );
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("vary")).toBe("Accept");
  });

  test("addresses outside /docs pass through untouched", () => {
    const response = run("/llms.txt", "text/markdown");
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.headers.get("vary")).toBeNull();
  });
});
