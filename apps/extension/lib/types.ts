export interface User {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: string;
}

export interface Entry {
  _id: string;
  kind: "tool" | "skill" | "mcp";
  slug: string;
  name: string;
  tagline: string;
  categories: string[];
  pricing: string;
  ogImage: string | null;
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

export interface ChatResult {
  answer: string;
  entries?: Entry[];
}

export type ViewTab = "save" | "search" | "news" | "chat" | "library";
