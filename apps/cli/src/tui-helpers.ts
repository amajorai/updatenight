import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { Entry, NewsItem } from "./api.ts";

export const COLORS = {
	background: "#11131a",
	border: "#343946",
	cyan: "#67d8d2",
	error: "#ff7c79",
	foreground: "#e9e9ee",
	green: "#9bd49d",
	muted: "#8f96a4",
	row: "#222733",
	yellow: "#f6c453",
} as const;

export const TABS = ["Search", "News", "Browse"] as const;
export type Tab = (typeof TABS)[number];

export const KINDS: readonly {
	readonly kind: CatalogEntryKind;
	readonly label: string;
}[] = [
	{ kind: "tool", label: "Tools" },
	{ kind: "skill", label: "Skills" },
	{ kind: "mcp", label: "MCP Servers" },
	{ kind: "component-library", label: "Component Libraries" },
	{ kind: "component", label: "Components" },
];

export const CATEGORIES: readonly {
	readonly label: string;
	readonly slug: string | null;
}[] = [
	{ label: "All categories", slug: null },
	{ label: "Agent Frameworks", slug: "agent-framework" },
	{ label: "TypeScript", slug: "typescript" },
	{ label: "Python", slug: "python" },
	{ label: "LLMs", slug: "llm" },
	{ label: "Embeddings", slug: "embedding" },
	{ label: "Vector DBs", slug: "vector-db" },
	{ label: "RAG", slug: "rag" },
	{ label: "MCP Servers", slug: "mcp-server" },
	{ label: "CLIs", slug: "cli" },
	{ label: "SDKs", slug: "sdk" },
	{ label: "UI", slug: "ui" },
	{ label: "Testing", slug: "testing" },
	{ label: "Observability", slug: "observability" },
	{ label: "Deployment", slug: "deployment" },
	{ label: "Search", slug: "search" },
	{ label: "Code Gen", slug: "code-gen" },
	{ label: "Data", slug: "data" },
	{ label: "Voice", slug: "voice" },
	{ label: "Multimodal", slug: "multimodal" },
	{ label: "Fine-Tuning", slug: "fine-tuning" },
	{ label: "Other", slug: "other" },
];

export type SelectedItem =
	| { readonly kind: "entry"; readonly item: Entry }
	| { readonly kind: "news"; readonly item: NewsItem };

export const visibleWindowStart = (
	selectedIndex: number,
	itemCount: number,
	windowSize: number,
): number =>
	Math.max(
		0,
		Math.min(
			selectedIndex - windowSize + 1,
			Math.max(0, itemCount - windowSize),
		),
	);

export const truncate = (value: string, maximumLength: number): string => {
	if (value.length <= maximumLength) {
		return value;
	}
	return maximumLength > 1 ? `${value.slice(0, maximumLength - 1)}…` : "…";
};

export const nextTab = (tab: Tab, direction: 1 | -1): Tab => {
	const currentIndex = TABS.indexOf(tab);
	const nextIndex = (currentIndex + direction + TABS.length) % TABS.length;
	return TABS[nextIndex] ?? "Search";
};

export const nextIndex = (
	current: number,
	direction: -1 | 1,
	count: number,
): number =>
	count === 0 ? 0 : Math.max(0, Math.min(count - 1, current + direction));

export const printableCharacter = (key: {
	readonly ctrl: boolean;
	readonly meta: boolean;
	readonly name: string;
	readonly option: boolean;
	readonly shift: boolean;
}): string | null => {
	if (key.ctrl || key.meta || key.option) {
		return null;
	}
	if (key.name === "space") {
		return " ";
	}
	if (key.name.length !== 1) {
		return null;
	}
	return key.shift && /^[a-z]$/.test(key.name)
		? key.name.toUpperCase()
		: key.name;
};

export const statusMessage = (error: unknown): string =>
	error instanceof Error ? error.message : "The request failed.";
