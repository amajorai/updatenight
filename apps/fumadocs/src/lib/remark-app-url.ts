import { appUrl, defaultAppUrl } from "./shared";

/**
 * The docs pages name the web app by its default address (defaultAppUrl).
 * This remark plugin rewrites that address, and its bare host name in prose,
 * to appUrl at build time, in links, text, inline code, code blocks and JSX
 * attributes. Nothing changes while the two are the same.
 */

interface MdNode {
  attributes?: { value?: unknown }[];
  children?: MdNode[];
  url?: string;
  value?: unknown;
}

export function rewriteAppUrl(text: string, from: string, to: string): string {
  if (from === to) {
    return text;
  }
  return text
    .replaceAll(from, to)
    .replaceAll(new URL(from).host, new URL(to).host);
}

function rewriteNode(node: MdNode, from: string, to: string): void {
  if (typeof node.url === "string") {
    node.url = rewriteAppUrl(node.url, from, to);
  }
  if (typeof node.value === "string") {
    node.value = rewriteAppUrl(node.value, from, to);
  }
  for (const attribute of node.attributes ?? []) {
    if (typeof attribute.value === "string") {
      attribute.value = rewriteAppUrl(attribute.value, from, to);
    }
  }
  for (const child of node.children ?? []) {
    rewriteNode(child, from, to);
  }
}

export function remarkAppUrl(options: { from?: string; to?: string } = {}) {
  const from = options.from ?? defaultAppUrl;
  const to = options.to ?? appUrl;
  return (tree: MdNode) => {
    rewriteNode(tree, from, to);
  };
}
