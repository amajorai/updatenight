// What the extension reads from a page before saving it to the private
// library, and the rules that guess what kind of find it is.

export type SaveType =
  | "tool"
  | "repo"
  | "mcp"
  | "skill"
  | "component"
  | "article"
  | "news"
  | "video";

export const SAVE_TYPES: { value: SaveType; label: string }[] = [
  { value: "tool", label: "Tool" },
  { value: "repo", label: "Repo" },
  { value: "mcp", label: "MCP server" },
  { value: "skill", label: "Skill" },
  { value: "component", label: "Component" },
  { value: "article", label: "Article" },
  { value: "news", label: "News" },
  { value: "video", label: "Video" },
];

export function saveTypeLabel(type: SaveType): string {
  return SAVE_TYPES.find((t) => t.value === type)?.label ?? "Tool";
}

export interface PageMeta {
  /** The address of the page, without the #hash. */
  url: string;
  canonicalUrl: string | null;
  title: string;
  description: string;
  cover: string | null;
  favicon: string | null;
  siteName: string | null;
  ogType: string | null;
  publishedTime: string | null;
  keywords: string[];
  /** The page has an <article> element or article:* meta. */
  articleLike: boolean;
  /** Text the person has selected on the page, if any. */
  selection: string;
}

/**
 * Reads the page's own metadata. It runs inside the page: from the content
 * script, or injected with browser.scripting.executeScript({ func }). It must
 * stay self-contained (no imports, no outer helpers), since executeScript
 * sends only the function's source.
 */
export function readPageMeta(): PageMeta {
  const doc = document;
  const abs = (value: string | null | undefined): string | null => {
    if (!value) return null;
    try {
      const url = new URL(value.trim(), doc.baseURI);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch {
      return null;
    }
  };
  const meta = (...names: string[]): string | null => {
    for (const name of names) {
      const el = doc.querySelector(
        `meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`
      );
      const content = el?.getAttribute("content")?.trim();
      if (content) return content;
    }
    return null;
  };
  const metaAll = (name: string): string[] =>
    Array.from(doc.querySelectorAll(`meta[property="${name}"], meta[name="${name}"]`))
      .map((el) => el.getAttribute("content")?.trim() ?? "")
      .filter(Boolean);

  const here = new URL(location.href);
  here.hash = "";

  // A site that goes to another page without a page load can leave the head of
  // the first page in place (YouTube does). Those words, that picture and that
  // address are not this page's.
  const loadedAs = abs(performance.getEntriesByType("navigation")[0]?.name);
  const barePath = (url: URL) => (url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname);
  const isFirstPage = (declared: string | null): boolean => {
    if (!declared || !loadedAs) return false;
    const said = new URL(declared);
    const first = new URL(loadedAs);
    if (barePath(said) !== barePath(first)) return false;
    if (barePath(said) !== barePath(here)) return true;
    // The same path: a page such as /watch?v=1 is told apart by its query.
    return Array.from(said.searchParams).some(
      ([name, value]) => first.searchParams.get(name) === value && here.searchParams.get(name) !== value
    );
  };

  const declaredCanonical = abs(doc.querySelector('link[rel="canonical"]')?.getAttribute("href"));
  const canonical = isFirstPage(declaredCanonical) ? null : declaredCanonical;
  const declaredTitle = meta("og:title", "twitter:title");
  // A title that is also the tab's title now was updated with the page.
  const titleIsCurrent = declaredTitle !== null && doc.title.includes(declaredTitle);
  const headIsOld = !titleIsCurrent && isFirstPage(abs(meta("og:url")) ?? declaredCanonical);
  const pageMeta = (...names: string[]): string | null => (headIsOld ? null : meta(...names));

  // Favicon: the biggest declared icon, an apple-touch-icon first.
  let favicon: string | null = null;
  let best = -1;
  for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>("link[rel][href]"))) {
    const rel = link.rel.toLowerCase();
    if (!/(^|\s)(icon|apple-touch-icon|apple-touch-icon-precomposed)(\s|$)/.test(rel)) continue;
    const sizes = link.getAttribute("sizes") ?? "";
    const size = sizes === "any" ? 512 : Number.parseInt(sizes, 10) || (rel.includes("apple") ? 180 : 32);
    const href = abs(link.getAttribute("href"));
    if (href && size > best) {
      best = size;
      favicon = href;
    }
  }
  if (!favicon) favicon = `${here.origin}/favicon.ico`;

  const keywords: string[] = [];
  const pushWords = (words: string[]) => {
    for (const raw of words) {
      const word = raw.trim().toLowerCase();
      if (word && word.length <= 32 && !keywords.includes(word)) keywords.push(word);
    }
  };
  if (!headIsOld) {
    pushWords(metaAll("article:tag"));
    pushWords(metaAll("video:tag"));
  }
  pushWords((pageMeta("keywords") ?? "").split(","));
  // GitHub topics
  pushWords(
    Array.from(doc.querySelectorAll("a.topic-tag, a[data-octo-click='topic_click']")).map(
      (a) => a.textContent ?? ""
    )
  );

  const selection = (window.getSelection?.()?.toString() ?? "").trim().slice(0, 4000);

  return {
    url: here.href,
    canonicalUrl: canonical,
    title: (pageMeta("og:title", "twitter:title") ?? doc.title ?? "").trim().slice(0, 300),
    description: (pageMeta("og:description", "description", "twitter:description") ?? "")
      .trim()
      .slice(0, 600),
    cover: abs(pageMeta("og:image:secure_url", "og:image", "twitter:image", "twitter:image:src", "image")),
    favicon,
    siteName: meta("og:site_name", "application-name"),
    ogType: pageMeta("og:type"),
    publishedTime: pageMeta("article:published_time", "datePublished", "date"),
    keywords: keywords.slice(0, 12),
    articleLike:
      Boolean(doc.querySelector("article")) || Boolean(pageMeta("article:published_time", "article:section")),
    selection,
  };
}

/** Metadata for a tab whose page could not be read (no script access). */
export function metaFromTab(tab: { url?: string; title?: string; favIconUrl?: string }): PageMeta {
  const url = tab.url ?? "";
  let favicon: string | null = tab.favIconUrl ?? null;
  if (!favicon) {
    try {
      favicon = `${new URL(url).origin}/favicon.ico`;
    } catch {
      favicon = null;
    }
  }
  return {
    url: url.split("#")[0],
    canonicalUrl: null,
    title: tab.title ?? "",
    description: "",
    cover: null,
    favicon,
    siteName: null,
    ogType: null,
    publishedTime: null,
    keywords: [],
    articleLike: false,
    selection: "",
  };
}

export function isSavableUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    // Stores block extensions, so a save from there could never be read.
    if (parsed.hostname === "chromewebstore.google.com") return false;
    if (parsed.hostname === "chrome.google.com" && parsed.pathname.startsWith("/webstore")) return false;
    if (parsed.hostname === "addons.mozilla.org") return false;
    return true;
  } catch {
    return false;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function pathOf(url: string): string[] {
  try {
    return new URL(url).pathname.split("/").filter(Boolean);
  } catch {
    return [];
  }
}

const matchesHost = (host: string, list: string[]) =>
  list.some((h) => host === h || host.endsWith(`.${h}`));

const VIDEO_HOSTS = ["youtube.com", "youtu.be", "vimeo.com", "loom.com", "twitch.tv", "wistia.com"];
const MCP_HOSTS = ["smithery.ai", "mcp.so", "pulsemcp.com", "mcpservers.org", "mcpmarket.com", "modelcontextprotocol.io"];
const SKILL_HOSTS = ["skills.sh", "skillsmp.com", "claudeskills.info"];
const COMPONENT_HOSTS = [
  "ui.shadcn.com",
  "21st.dev",
  "magicui.design",
  "reactbits.dev",
  "ui.aceternity.com",
  "originui.com",
  "coss.com",
  "motion-primitives.com",
  "hyperui.dev",
  "tailwindui.com",
];
export const NEWS_HOSTS = [
  "theverge.com",
  "techcrunch.com",
  "reuters.com",
  "bloomberg.com",
  "nytimes.com",
  "wsj.com",
  "ft.com",
  "bbc.com",
  "bbc.co.uk",
  "cnbc.com",
  "cnn.com",
  "apnews.com",
  "arstechnica.com",
  "wired.com",
  "venturebeat.com",
  "theinformation.com",
  "axios.com",
  "engadget.com",
  "zdnet.com",
  "404media.co",
  "semafor.com",
  "theguardian.com",
  "businessinsider.com",
  "fortune.com",
  "forbes.com",
  "technologyreview.com",
  "theregister.com",
  "news.ycombinator.com",
  "platformer.news",
  "straitstimes.com",
  "channelnewsasia.com",
];
const ARTICLE_HOSTS = ["medium.com", "substack.com", "dev.to", "hashnode.dev", "hashnode.com", "mirror.xyz", "ghost.io"];

/**
 * Guesses the kind of find. Order matters: the most specific signal wins.
 * The person can change it in the type chip before saving.
 */
export function detectSaveType(meta: Pick<PageMeta, "url" | "title" | "description" | "ogType" | "keywords" | "publishedTime" | "articleLike">): SaveType {
  const host = hostOf(meta.url);
  const path = pathOf(meta.url);
  const text = `${meta.title} ${meta.description} ${meta.keywords.join(" ")}`.toLowerCase();
  const mcpHint = /\bmcp\b|model context protocol|mcp[- ]server/.test(text) || path.some((p) => /(^|-)mcp(-|$)/i.test(p));
  const skillHint = /\bskill\.md\b|\bagent skills?\b|\bclaude skills?\b/.test(text) || path.includes("skills");

  if (matchesHost(host, VIDEO_HOSTS) || (meta.ogType ?? "").startsWith("video")) return "video";
  if (matchesHost(host, MCP_HOSTS)) return "mcp";
  if (matchesHost(host, SKILL_HOSTS)) return "skill";
  if (matchesHost(host, COMPONENT_HOSTS)) return "component";

  if (host === "github.com" && path.length >= 2) {
    if (mcpHint) return "mcp";
    if (skillHint) return "skill";
    return "repo";
  }
  if (host === "npmjs.com" && path[0] === "package") {
    return mcpHint ? "mcp" : "tool";
  }
  if (mcpHint && /mcp[- ]server|model context protocol/.test(text)) return "mcp";

  if (matchesHost(host, NEWS_HOSTS)) return "news";
  if (
    matchesHost(host, ARTICLE_HOSTS) ||
    meta.ogType === "article" ||
    Boolean(meta.publishedTime) ||
    path.includes("blog") ||
    path.includes("posts") ||
    host.startsWith("blog.")
  ) {
    return "article";
  }
  return "tool";
}

/** A tidier title: GitHub's "GitHub - owner/repo: text" becomes "owner/repo". */
export function cleanTitle(meta: Pick<PageMeta, "url" | "title">): string {
  const host = hostOf(meta.url);
  const title = meta.title.trim();
  if (host === "github.com") {
    const match = /^GitHub - ([^:]+?)(?::.*)?$/.exec(title);
    if (match) return match[1].trim();
  }
  return title.replace(/\s+/g, " ");
}

export function domainOf(url: string): string {
  return hostOf(url);
}

/** Up to five short tags offered for one click, from the page's own keywords. */
export function suggestTags(meta: Pick<PageMeta, "keywords">, taken: string[]): string[] {
  return meta.keywords
    .map((k) => k.replace(/^#/, "").trim())
    .filter((k) => k.length >= 2 && k.length <= 24 && !/\s{2,}/.test(k) && !taken.includes(k))
    .slice(0, 5);
}

/** Maps a directory entry kind onto a save type. */
export function typeFromEntryKind(kind: string | undefined): SaveType | null {
  switch (kind) {
    case "tool":
      return "tool";
    case "mcp":
      return "mcp";
    case "skill":
      return "skill";
    case "component-library":
    case "component":
      return "component";
    default:
      return null;
  }
}
