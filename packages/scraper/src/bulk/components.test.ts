import { describe, expect, it } from "bun:test";
import { FakeEntryModel } from "../component-libraries/fake-entry-model.ts";
import {
	componentsFromAnswer,
	runComponentsAi,
	sameSiteLinks,
} from "./components.ts";
import type { PipelineDeps } from "./deps.ts";

const docsHtml = `
<a href="/docs/components/dock">Dock</a>
<a href="/docs/components/marquee#usage">Marquee</a>
<a href="/docs/installation">Installation</a>
<a href="https://elsewhere.dev/docs/components/card">Card</a>
<a href="/">Home</a>`;

describe("AI component listing", () => {
	it("offers only same-site links without fragments", () => {
		const links = sameSiteLinks(
			docsHtml,
			"https://ui.example.com/docs",
			(url) => new URL(url).hostname === "ui.example.com"
		);
		expect(links).toEqual([
			{ text: "Dock", url: "https://ui.example.com/docs/components/dock" },
			{
				text: "Marquee",
				url: "https://ui.example.com/docs/components/marquee",
			},
			{ text: "Installation", url: "https://ui.example.com/docs/installation" },
		]);
	});

	it("keeps only answers whose URL was offered", () => {
		const links = [
			{ text: "Dock", url: "https://ui.example.com/docs/components/dock" },
			{
				text: "Marquee",
				url: "https://ui.example.com/docs/components/marquee",
			},
		];
		const components = componentsFromAnswer(
			{
				components: [
					{ name: "Dock", url: "https://ui.example.com/docs/components/dock" },
					{
						name: "Made up",
						url: "https://ui.example.com/docs/components/made-up",
					},
					{
						name: "Marquee",
						url: "https://ui.example.com/docs/components/marquee?x=1",
					},
					{
						name: "Dock again",
						url: "https://ui.example.com/docs/components/dock",
					},
				],
			},
			links
		);
		expect(components).toEqual([
			{
				block: false,
				docsUrl: "https://ui.example.com/docs/components/dock",
				name: "Dock",
				slug: "dock",
			},
			{
				block: false,
				docsUrl: "https://ui.example.com/docs/components/marquee",
				name: "Marquee",
				slug: "marquee",
			},
		]);
	});

	it("runs only with a Claude login and marks AI components", async () => {
		const Entry = new FakeEntryModel([
			{
				_id: "lib",
				kind: "component-library",
				slug: "example-ui",
				name: "Example UI",
				status: "published",
				homepageUrl: "https://ui.example.com",
				docsUrl: "https://ui.example.com/docs",
				componentSource: "none",
				componentSyncNote: "registry: HTTP 404 (4 URLs tried)",
			},
		]);
		const prompts: string[] = [];
		const deps = {
			ai: {
				requireLogin: () => undefined,
				limitRetryAt: () => null,
				triageModel: "triage-model",
				queryObject: (prompt: string) => {
					prompts.push(prompt);
					return Promise.resolve({
						object: {
							components: [
								{
									name: "Dock",
									url: "https://ui.example.com/docs/components/dock",
								},
							],
						},
						usage: {},
					});
				},
			},
			connect: async () => undefined,
			log: () => undefined,
			models: { Entry },
			now: () => new Date("2026-11-29T02:00:00Z"),
		} as unknown as PipelineDeps;
		const network = {
			assertPublicHttpsUrl: async (url: string) => new URL(url),
			fetchHtml: (url: string) => {
				if (
					url === "https://ui.example.com/docs" ||
					url === "https://ui.example.com/"
				) {
					return Promise.resolve({ html: docsHtml, url });
				}
				return Promise.resolve({
					html: '<h1>Dock</h1><meta name="description" content="A macOS style dock.">',
					url,
				});
			},
			fetchText: () => Promise.reject(new Error("not used")),
		};

		const stats = await runComponentsAi(deps, {}, network);

		expect(stats).toMatchObject({
			items: 1,
			calls: 1,
			withComponents: 1,
			components: 1,
		});
		expect(prompts[0]).toContain("https://ui.example.com/docs/components/dock");
		const dock = Entry.docs.find((doc) => doc.kind === "component");
		expect(dock).toMatchObject({
			componentSource: "ai",
			componentSlug: "dock",
			status: "published",
			tagline: "A macOS style dock.",
		});
		expect(Entry.docs[0]?.componentSource).toBe("ai");

		// A second run asks nothing: the library has components now.
		await runComponentsAi(deps, {}, network);
		expect(prompts).toHaveLength(1);

		const noLogin = {
			...deps,
			ai: {
				...deps.ai,
				requireLogin: () => {
					throw new Error("no login");
				},
			},
		} as PipelineDeps;
		await expect(runComponentsAi(noLogin, {}, network)).rejects.toThrow(
			"no login"
		);
	});
});
