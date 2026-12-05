/**
 * The Markdown copy of a generated API reference page. Its MDX body is only
 * the `<APIPage />` layout, so the Markdown is rendered from the OpenAPI
 * document instead: each operation with its auth, parameters, request and
 * response schemas, then every component schema they refer to.
 */

/** One `{ path, method }` pair a generated `<APIPage>` renders. */
export interface EndpointOperation {
  method: string;
  path: string;
}

type JsonRecord = Record<string, unknown>;

const OPERATIONS_PROP = /operations=\{(\[[^\n]*?\])\}/;
const SCHEMA_REF = "#/components/schemas/";

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The operations a generated reference page renders, read from its raw MDX. */
export function parseEndpointOperations(raw: string): EndpointOperation[] {
  const match = OPERATIONS_PROP.exec(raw);
  if (!match?.[1]) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.flatMap((item: unknown) =>
      isRecord(item) &&
      typeof item.path === "string" &&
      typeof item.method === "string"
        ? [{ method: item.method, path: item.path }]
        : [],
    );
  } catch {
    return [];
  }
}

const SCHEME_NAMES: Record<string, string> = {
  bearerAuth: "Bearer token",
  sessionCookie: "session cookie",
};

/** Who may call the route: public, optional sign-in, or the schemes it needs. */
function authLine(security: unknown): string {
  if (!Array.isArray(security) || security.length === 0) {
    return "None (public)";
  }
  const optional = security.some(
    (entry) => isRecord(entry) && Object.keys(entry).length === 0,
  );
  const names = security.flatMap((entry) =>
    isRecord(entry)
      ? Object.keys(entry).map((scheme) => SCHEME_NAMES[scheme] ?? scheme)
      : [],
  );
  if (names.length === 0) {
    return "None (public)";
  }
  return optional
    ? `Optional: ${names.join(" or ")} (more results or limits when signed in)`
    : names.join(" or ");
}

function schemaBlock(label: string, schema: unknown): string[] {
  return [
    "",
    `**${label}**`,
    "",
    "```json",
    JSON.stringify(schema, null, 2),
    "```",
  ];
}

/** Each media type of a request body or response, with its schema. */
function contentBlocks(label: string, value: unknown): string[] {
  const content = isRecord(value) ? value.content : undefined;
  if (!isRecord(content)) {
    return [];
  }
  return Object.entries(content).flatMap(([type, media]) =>
    isRecord(media) && media.schema !== undefined
      ? schemaBlock(`${label} (${type})`, media.schema)
      : [],
  );
}

function operationOf(
  document: unknown,
  { method, path }: EndpointOperation,
): JsonRecord | null {
  const paths = isRecord(document) ? document.paths : undefined;
  const item = isRecord(paths) ? paths[path] : undefined;
  const operation = isRecord(item) ? item[method.toLowerCase()] : undefined;
  return isRecord(operation) ? operation : null;
}

/** The Markdown of one operation of the OpenAPI document. */
export function renderOperationMarkdown(
  document: unknown,
  endpoint: EndpointOperation,
): string {
  const lines = [`## \`${endpoint.method.toUpperCase()} ${endpoint.path}\``];
  const operation = operationOf(document, endpoint);
  if (!operation) {
    return lines.join("\n");
  }
  if (typeof operation.summary === "string") {
    lines.push("", operation.summary);
  }
  if (typeof operation.description === "string") {
    lines.push("", operation.description);
  }
  lines.push("", `- Auth: ${authLine(operation.security)}`);
  if (typeof operation.operationId === "string") {
    lines.push(`- Operation id: \`${operation.operationId}\``);
  }
  const parameters = Array.isArray(operation.parameters)
    ? operation.parameters.filter(isRecord)
    : [];
  for (const parameter of parameters) {
    if (
      typeof parameter.name !== "string" ||
      typeof parameter.in !== "string"
    ) {
      continue;
    }
    const required = parameter.required === true ? ", required" : "";
    const type =
      isRecord(parameter.schema) && typeof parameter.schema.type === "string"
        ? `${parameter.schema.type}, `
        : "";
    const about =
      typeof parameter.description === "string"
        ? `: ${parameter.description}`
        : "";
    lines.push(
      `- Parameter \`${parameter.name}\` (${type}${parameter.in}${required})${about}`,
    );
  }
  lines.push(...contentBlocks("Request body", operation.requestBody));
  const responses = isRecord(operation.responses) ? operation.responses : {};
  for (const [status, response] of Object.entries(responses)) {
    const description =
      isRecord(response) && typeof response.description === "string"
        ? response.description
        : "";
    const blocks = contentBlocks(`Response ${status}`, response);
    if (blocks.length > 0) {
      lines.push("", `Response ${status}: ${description}`, ...blocks);
    } else {
      lines.push("", `**Response ${status}**: ${description}`);
    }
  }
  return lines.join("\n");
}

/** Every component schema name a value refers to, directly or through others. */
export function referencedSchemas(
  document: unknown,
  roots: unknown[],
): string[] {
  const components = isRecord(document) ? document.components : undefined;
  const schemas = isRecord(components) ? components.schemas : undefined;
  const found = new Set<string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!isRecord(value)) {
      return;
    }
    const ref = value.$ref;
    if (typeof ref === "string" && ref.startsWith(SCHEMA_REF)) {
      const name = ref.slice(SCHEMA_REF.length);
      if (!found.has(name)) {
        found.add(name);
        visit(isRecord(schemas) ? schemas[name] : undefined);
      }
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(roots);
  return [...found].sort();
}

/**
 * The Markdown of a reference page: its description, each operation, then the
 * component schemas they refer to. `null` when the page names no operation,
 * so the caller falls back to the processed Markdown.
 */
export function renderReferenceMarkdown(
  document: unknown,
  operations: EndpointOperation[],
  description?: string,
): string | null {
  if (operations.length === 0) {
    return null;
  }
  const components = isRecord(document) ? document.components : undefined;
  const schemas = isRecord(components) ? components.schemas : undefined;
  const used = referencedSchemas(
    document,
    operations.map((operation) => operationOf(document, operation)),
  );
  const schemaSection =
    used.length > 0 && isRecord(schemas)
      ? [
          "## Schemas",
          ...used.map((name) =>
            schemaBlock(`\`${name}\``, schemas[name]).join("\n").trimStart(),
          ),
        ]
      : [];
  return [
    ...(description ? [description] : []),
    ...operations.map((operation) =>
      renderOperationMarkdown(document, operation),
    ),
    ...schemaSection,
  ].join("\n\n");
}
