import type { EntryDraft } from "@updatenight/types";
import type { EntryExtractor } from "./entry.ts";

export const MASTRA_URL = "https://mastra.ai";

/** A short page in the shape of the Mastra home page. */
export const MASTRA_PAGE = `<!doctype html><html><head><title>Mastra</title>
<meta name="description" content="A TypeScript framework for AI agents.">
</head><body><h1>Mastra</h1>
<p>Mastra is an open source TypeScript framework to build AI agents and workflows.
It has memory, tools and tracing, and runs next to an existing web app.</p>
</body></html>`;

/** What the extractor answers for that page. */
export const MASTRA_DRAFT: EntryDraft = {
	kind: "tool",
	name: "Mastra",
	slug: "mastra",
	tagline: "A TypeScript framework for AI agents and workflows.",
	description: "Mastra is a framework to build AI agents in TypeScript.",
	homepageUrl: MASTRA_URL,
	repoUrl: "https://github.com/mastra-ai/mastra",
	installSnippet: "npm create mastra@latest",
	categories: ["agent-framework"],
	tags: ["typescript", "agents"],
	pricing: "open-source",
	confidence: 0.9,
	source: { kind: "manual" },
	sponsored: false,
	featured: false,
	screenshots: [],
};

/** An extractor on fixtures that remembers the links it was asked for. */
export function fakeExtractor(changes: Partial<EntryExtractor> = {}) {
	const asked: string[] = [];
	const extractor: EntryExtractor = {
		assertReady: () => undefined,
		content: {
			fetchHtml: (url) => Promise.resolve({ html: MASTRA_PAGE, url }),
		},
		extract: (url) => {
			asked.push(url);
			return Promise.resolve({ ...MASTRA_DRAFT, homepageUrl: url });
		},
		limitRetryAt: () => null,
		...changes,
	};
	return { asked, extractor };
}

/** A link check without DNS that refuses the hosts in `refused`. */
export function fakeCheck(...refused: string[]) {
	return (url: string) =>
		refused.includes(new URL(url).hostname)
			? Promise.reject(new Error("not a public address"))
			: Promise.resolve();
}
