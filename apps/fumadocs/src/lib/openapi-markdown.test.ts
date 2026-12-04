import { describe, expect, it } from "bun:test";

import {
  parseEndpointOperations,
  referencedSchemas,
  renderReferenceMarkdown,
} from "./openapi-markdown";

const document = {
  components: {
    schemas: {
      Entry: {
        properties: { brand: { $ref: "#/components/schemas/EntryBrand" } },
        type: "object",
      },
      EntryBrand: { properties: { name: { type: "string" } }, type: "object" },
      Error: { properties: { error: { type: "string" } }, type: "object" },
      Unused: { type: "string" },
    },
  },
  paths: {
    "/api/entries/{kind}/{slug}": {
      get: {
        description: "One published entry.",
        operationId: "getEntry",
        parameters: [
          {
            in: "path",
            name: "kind",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Entry" },
              },
            },
            description: "The entry.",
          },
          "404": { description: "No such entry." },
        },
        security: [],
        summary: "Get an entry",
      },
    },
    "/api/library": {
      get: {
        responses: { "401": { description: "Not signed in." } },
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        summary: "List saves",
      },
    },
  },
};

describe("API reference Markdown", () => {
  it("reads the operations of a generated page", () => {
    const raw = `<APIPage document="./openapi/updatenight-public.json" webhooks={[]} operations={[{"path":"/api/library","method":"get"}]} hasHead={true} />`;
    expect(parseEndpointOperations(raw)).toEqual([
      { method: "get", path: "/api/library" },
    ]);
    expect(parseEndpointOperations("# No operations")).toEqual([]);
  });

  it("follows schema references through other schemas, once each", () => {
    expect(
      referencedSchemas(document, [{ $ref: "#/components/schemas/Entry" }]),
    ).toEqual(["Entry", "EntryBrand"]);
  });

  it("renders each operation with auth, parameters, responses and the schemas it uses", () => {
    const markdown = renderReferenceMarkdown(
      document,
      [
        { method: "get", path: "/api/entries/{kind}/{slug}" },
        { method: "get", path: "/api/library" },
      ],
      "Read the catalog.",
    );
    expect(markdown).toStartWith("Read the catalog.");
    expect(markdown).toContain("## `GET /api/entries/{kind}/{slug}`");
    expect(markdown).toContain("- Auth: None (public)");
    expect(markdown).toContain("- Parameter `kind` (string, path, required)");
    expect(markdown).toContain("**Response 404**: No such entry.");
    expect(markdown).toContain("- Auth: Bearer token or session cookie");
    expect(markdown).toContain("## Schemas");
    expect(markdown).toContain("**`EntryBrand`**");
    expect(markdown).not.toContain("Unused");
  });

  it("gives nothing for a page without operations", () => {
    expect(renderReferenceMarkdown(document, [])).toBeNull();
  });
});
