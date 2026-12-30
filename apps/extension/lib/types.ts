export interface User {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: string;
}

export interface Entry {
  _id: string;
  kind: "tool" | "skill" | "mcp" | "component" | "component-library";
  slug: string;
  /** A single component: its library, and its name in that library. */
  componentLibrarySlug?: string | null;
  componentSlug?: string | null;
  name: string;
  tagline: string;
  categories: string[];
  pricing: string;
  ogImage: string | null;
  logo?: string | null;
  homepageUrl: string;
  score?: number;
}

export interface NewsItem {
  _id: string;
  title: string;
  summary: string;
  sourceUrl: string;
  sourceName: string;
  postedAt: string;
  category: string;
  sentiment: string;
  whyItMatters?: string;
  image?: string | null;
}

export interface SavedEntry {
  _id: string;
  entryId: Entry | null;
  tags: string[];
  note: string;
  createdAt: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type ViewTab = "save" | "search" | "news" | "library";
