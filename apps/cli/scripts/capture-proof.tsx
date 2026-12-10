import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { act } from "react";
import type { CatalogApi, Entry, NewsItem } from "../src/api.ts";
import { CatalogApp } from "../src/tui.tsx";

const entries: Entry[] = [
	{
		_id: "entry-button",
		kind: "component",
		slug: "shadcn-ui-button",
		name: "Button",
		tagline: "A flexible action control with clear visual hierarchy.",
		pricing: "open-source",
		categories: ["UI", "React"],
		homepageUrl: "https://ui.shadcn.com/docs/components/button",
		installSnippet: "un add component shadcn-ui-button",
		description: "A flexible action control for React interfaces.",
		repoUrl: "https://github.com/shadcn-ui/ui",
		docsUrl: "https://ui.shadcn.com/docs/components/button",
		componentLibrarySlug: "shadcn-ui",
		componentSlug: "button",
	},
	{
		_id: "entry-bun",
		kind: "tool",
		slug: "bun",
		name: "Bun",
		tagline: "A fast JavaScript runtime and package manager.",
		pricing: "open-source",
		categories: ["runtime", "javascript"],
		homepageUrl: "https://bun.sh",
		description: "A fast all-in-one JavaScript runtime.",
	},
];

const news: NewsItem = {
	title: "The latest in AI developer tools",
	summary: "A concise update from across the developer ecosystem.",
	sourceName: "Update Night",
	sourceUrl: "https://app.updatenight.com/news",
	topics: ["AI", "Developer tools"],
	postedAt: "2026-09-25T10:00:00.000Z",
};

const api: CatalogApi = {
	getEntry: async () => {
		const entry = entries[0];
		if (!entry) {
			throw new Error("The proof catalog has no entries.");
		}
		return entry;
	},
	getEntryFiles: async () => ({
		files: [{ path: "src/components/ui/button.tsx", content: "export {};" }],
	}),
	getNews: async () => ({ items: [news], total: 1, page: 1, limit: 30 }),
	listEntries: async () => ({
		items: entries,
		total: entries.length,
		page: 1,
		limit: 20,
		pages: 1,
	}),
	semanticSearch: async () => ({
		items: entries,
		total: entries.length,
		page: 1,
		limit: 20,
		pages: 1,
	}),
};

const outputPath = resolve(
	process.argv[2] ??
		resolve(
			import.meta.dir,
			"../../../verification/cli-opentui-proof.frame.json",
		),
);
const { testRender } = await import("@opentui/react/test-utils");
let setup: Awaited<ReturnType<typeof testRender>> | undefined;
await act(async () => {
	setup = await testRender(
		<CatalogApp api={api} token={null} onQuit={() => {}} />,
		{ width: 100, height: 30 },
	);
	await setup.renderOnce();
});
if (!setup) {
	throw new Error("The OpenTUI test renderer did not start.");
}

try {
	for (const character of "button") {
		await act(async () => {
			setup.mockInput.pressKey(character);
			await setup.flush();
		});
	}
	await act(async () => {
		await new Promise((resolveWait) => setTimeout(resolveWait, 500));
		await setup.flush();
	});
	const capturedFrame = setup.captureSpans();
	const frame = {
		cols: capturedFrame.cols,
		cursor: capturedFrame.cursor,
		lines: capturedFrame.lines.map((line) => ({
			spans: line.spans.map((span) => ({
				attributes: span.attributes,
				bg: span.bg.toInts(),
				fg: span.fg.toInts(),
				text: span.text,
				width: span.width,
			})),
		})),
		rows: capturedFrame.rows,
	};
	await mkdir(dirname(outputPath), { recursive: true });
	await Bun.write(outputPath, `${JSON.stringify(frame, null, 2)}\n`);
	process.stdout.write(`Captured OpenTUI product frame: ${outputPath}\n`);
} finally {
	await act(async () => {
		setup.renderer.destroy();
	});
}
