import { describe, expect, it } from "bun:test";

import {
  assembleDocument,
  mergeParts,
  updatenightPublicApi,
} from "./openapi-document";

const HTTP_METHODS = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
  "trace",
]);

/** Every `$ref` string anywhere in a value. */
function collectRefs(value: unknown, refs: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRefs(item, refs);
    }
  } else if (typeof value === "object" && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key === "$ref" && typeof item === "string") {
        refs.push(item);
      } else {
        collectRefs(item, refs);
      }
    }
  }
  return refs;
}

function resolve(document: unknown, ref: string): unknown {
  let node: unknown = document;
  for (const segment of ref.replace(/^#\//, "").split("/")) {
    node =
      typeof node === "object" && node !== null
        ? (node as Record<string, unknown>)[segment]
        : undefined;
  }
  return node;
}

describe("the public API document", () => {
  const document = updatenightPublicApi as unknown as {
    components: Record<string, Record<string, unknown>>;
    openapi: string;
    paths: Record<string, Record<string, { tags?: string[] }>>;
    tags: { name: string }[];
  };

  it("is OpenAPI 3.1 with every public route and the shared components", () => {
    expect(document.openapi).toStartWith("3.1");
    expect(Object.keys(document.paths)).toHaveLength(37);
    // Fast-track review is off while its Polar product is not set, so the
    // document does not offer it.
    expect(Object.keys(document.paths)).not.toContain(
      "/api/tool-requests/{id}/fast-track",
    );
    expect(Object.keys(document.components.schemas)).toHaveLength(73);
    expect(Object.keys(document.components)).toEqual(
      expect.arrayContaining([
        "headers",
        "responses",
        "schemas",
        "securitySchemes",
      ]),
    );
  });

  it("resolves every internal reference", () => {
    const refs = collectRefs(document);
    expect(refs.length).toBeGreaterThan(0);
    const broken = refs.filter(
      (ref) => !ref.startsWith("#/") || resolve(document, ref) === undefined,
    );
    expect(broken).toEqual([]);
  });

  it("files each operation under exactly one declared tag", () => {
    const declared = new Set(document.tags.map((tag) => tag.name));
    for (const item of Object.values(document.paths)) {
      for (const [method, operation] of Object.entries(item)) {
        if (!HTTP_METHODS.has(method)) {
          continue;
        }
        expect(operation.tags).toHaveLength(1);
        expect(declared.has(operation.tags?.[0] ?? "")).toBe(true);
      }
    }
  });
});

describe("assembling the parts", () => {
  it("refuses a path or schema defined in two parts", () => {
    expect(() => mergeParts([{ "/a": {} }, { "/a": {} }], "path")).toThrow(
      'OpenAPI path "/a" is defined twice',
    );
  });

  it("keeps the head's shared components next to the merged schemas", () => {
    const document = assembleDocument(
      { components: { headers: { X: {} } }, openapi: "3.1.0" },
      [{ "/a": {} }, { "/b": {} }],
      [{ A: { type: "string" } }],
    ) as unknown as Record<string, Record<string, unknown>>;
    expect(Object.keys(document.paths ?? {})).toEqual(["/a", "/b"]);
    expect(document.components).toEqual({
      headers: { X: {} },
      schemas: { A: { type: "string" } },
    });
  });
});
