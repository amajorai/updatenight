import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import type { IssueStatus } from "@updatenight/types/newsletter";
import { loadNewsletterSettings } from "./config.ts";
import type { WriteIssueInput, WrittenIssue } from "./editor.ts";
import {
	type BuildIssueDeps,
	buildIssue,
	collectIssueLinks,
	type IssueDoc,
	type IssueStore,
} from "./issue.ts";
import { lastPeriod } from "./schedule.ts";
import {
	candidatesFixture,
	SITE,
	weeklyContentFixture,
} from "./select-fixtures.ts";
import type { IssueCandidates } from "./select-score.ts";
import { renderIssue } from "./template.ts";

const NOW = new Date("2026-12-05T03:00:00.000Z");
const SETTINGS = loadNewsletterSettings({ NEWSLETTER_WRITER: "ai" });
const PERIOD = lastPeriod("weekly", SETTINGS, NOW);

interface Row {
	doc: IssueDoc;
	id: string;
	status: IssueStatus;
}

/** An in-memory issue store with the unique index on kind and day. */
class MemoryIssues implements IssueStore {
	rows: Row[] = [];
	/** Set to make the next create lose a race to another run. */
	raceWith: Row | null = null;

	find(kind: string, periodKey: string) {
		const row = this.rows.find(
			(item) => item.doc.kind === kind && item.doc.periodKey === periodKey
		);
		return Promise.resolve(row ? { id: row.id, status: row.status } : null);
	}

	create(doc: IssueDoc) {
		if (this.raceWith) {
			this.rows.push(this.raceWith);
			this.raceWith = null;
		}
		if (
			this.rows.some(
				(row) =>
					row.doc.kind === doc.kind && row.doc.periodKey === doc.periodKey
			)
		) {
			return Promise.reject(
				Object.assign(new Error("E11000 duplicate key"), { code: 11_000 })
			);
		}
		const id = `issue-${this.rows.length + 1}`;
		this.rows.push({ id, doc, status: doc.status });
		return Promise.resolve(id);
	}

	replaceDraft(id: string, doc: IssueDoc) {
		const row = this.rows.find(
			(item) => item.id === id && item.status === "draft"
		);
		if (!row) {
			return Promise.resolve(false);
		}
		row.doc = doc;
		row.status = doc.status;
		return Promise.resolve(true);
	}
}

function deps(
	store: MemoryIssues,
	candidates: IssueCandidates = candidatesFixture()
): BuildIssueDeps & { writes: WriteIssueInput[] } {
	const writes: WriteIssueInput[] = [];
	return {
		writes,
		store,
		select: () => Promise.resolve(candidates),
		write: (input): Promise<WrittenIssue> => {
			writes.push(input);
			const content = weeklyContentFixture();
			const enough =
				input.candidates.news.length + input.candidates.tools.length > 0;
			return Promise.resolve({
				content: enough
					? content
					: { ...content, news: [], tools: [], trending: [] },
				writer: input.settings.writer,
				writerModel: input.settings.writer === "ai" ? "test-model" : null,
			});
		},
	};
}

function existing(status: IssueStatus): Row {
	return {
		id: "old-1",
		status,
		doc: {
			kind: "weekly",
			periodKey: PERIOD.periodKey,
			slug: PERIOD.slug,
		} as IssueDoc,
	};
}

describe("buildIssue", () => {
	it("makes a draft with its window, writer and links", async () => {
		const store = new MemoryIssues();
		const result = await buildIssue(
			{ now: NOW, period: PERIOD, settings: SETTINGS },
			deps(store)
		);
		expect(result.status).toBe("made");
		const row = store.rows[0];
		expect(row?.status).toBe("draft");
		expect(row?.doc.writer).toBe("ai");
		expect(row?.doc.writerModel).toBe("test-model");
		expect(row?.doc.windowStart).toEqual(PERIOD.windowStart);
		expect(row?.doc.scheduledAt).toEqual(PERIOD.scheduledAt);
		expect(row?.doc.links.length).toBeGreaterThan(10);
		expect(
			row?.doc.links.every(
				(link) => link.clicks === 0 && link.uniqueClicks === 0
			)
		).toBe(true);
	});

	it("leaves an existing issue alone", async () => {
		for (const status of ["draft", "sending", "sent"] as const) {
			const store = new MemoryIssues();
			store.rows.push(existing(status));
			const build = deps(store);
			const result = await buildIssue(
				{ now: NOW, period: PERIOD, settings: SETTINGS },
				build
			);
			expect(result).toEqual({ issueId: "old-1", status: "exists" });
			expect(build.writes).toHaveLength(0);
		}
	});

	it("writes a draft again in place with replaceDraft", async () => {
		const store = new MemoryIssues();
		store.rows.push(existing("draft"));
		const result = await buildIssue(
			{ now: NOW, period: PERIOD, settings: SETTINGS, replaceDraft: true },
			deps(store)
		);
		expect(result).toEqual({ issueId: "old-1", status: "made" });
		expect(store.rows).toHaveLength(1);
		expect(store.rows[0]?.doc.content.subject).toBe(
			weeklyContentFixture().subject
		);
	});

	it("never writes over an issue that went out, even with replaceDraft", async () => {
		const store = new MemoryIssues();
		store.rows.push(existing("sent"));
		const result = await buildIssue(
			{ now: NOW, period: PERIOD, settings: SETTINGS, replaceDraft: true },
			deps(store)
		);
		expect(result.status).toBe("exists");
		expect(store.rows[0]?.doc.content).toBeUndefined();
	});

	it("stores a quiet period as skipped without asking the model", async () => {
		const store = new MemoryIssues();
		const quiet = candidatesFixture({ tools: [], news: [], trending: [] });
		const build = deps(store, quiet);
		const result = await buildIssue(
			{ now: NOW, period: PERIOD, settings: SETTINGS },
			build
		);
		expect(result.status).toBe("empty");
		expect(store.rows[0]?.status).toBe("skipped");
		expect(build.writes[0]?.settings.writer).toBe("rules");
	});

	it("answers exists when another run made the issue first", async () => {
		const store = new MemoryIssues();
		store.raceWith = existing("draft");
		const result = await buildIssue(
			{ now: NOW, period: PERIOD, settings: SETTINGS },
			deps(store)
		);
		expect(result).toEqual({ issueId: "old-1", status: "exists" });
	});
});

describe("collectIssueLinks", () => {
	for (const kind of ["weekly", "daily"] as const) {
		it(`lists exactly the addresses the ${kind} email tracks, in order, once each`, async () => {
			const content = weeklyContentFixture();
			const slug = `${kind}-2026-12-05`;
			const tracked: string[] = [];
			await renderIssue(
				{ content, kind, periodKey: "2026-12-05" },
				{
					siteUrl: SITE,
					webViewUrl: `${SITE}/newsletter/${slug}`,
					upgradeUrl: `${SITE}/pricing`,
					unsubscribeUrl: `${SITE}/newsletter/unsubscribe?token=t`,
					preferencesUrl: `${SITE}/newsletter/preferences?token=t`,
					openPixelUrl: null,
					track: (url) => {
						if (!tracked.includes(url)) {
							tracked.push(url);
						}
						return url;
					},
				}
			);
			const links = collectIssueLinks(content, SITE, { kind, slug });
			expect(links.map((link) => link.url)).toEqual(tracked);
			expect(new Set(links.map((link) => link.url)).size).toBe(links.length);
			expect(links.some((link) => link.section === "sponsor")).toBe(true);
			expect(links.some((link) => link.url.endsWith("/pricing"))).toBe(
				kind === "weekly"
			);
		});
	}
});

describe("collectIssueLinks for one reader", () => {
	it("keeps the issue's list and adds the reader's own links after it", async () => {
		const content = weeklyContentFixture();
		const slug = "weekly-2026-12-05";
		const tool = content.tools[0];
		if (!tool) {
			throw new Error("fixture has no tools");
		}
		const forYou = {
			stories: [],
			tools: [
				{
					...tool,
					entryId: "e-x",
					url: `${SITE}/tools/x`,
					reason: "Matches AI agents",
				},
			],
		};
		const tracked: string[] = [];
		await renderIssue(
			{ content, forYou, kind: "weekly", periodKey: "2026-12-05" },
			{
				siteUrl: SITE,
				webViewUrl: `${SITE}/newsletter/${slug}`,
				upgradeUrl: `${SITE}/pricing`,
				unsubscribeUrl: `${SITE}/newsletter/unsubscribe?token=t`,
				preferencesUrl: `${SITE}/newsletter/preferences?token=t`,
				openPixelUrl: null,
				track: (url) => {
					if (!tracked.includes(url)) {
						tracked.push(url);
					}
					return url;
				},
			}
		);
		const issueLinks = collectIssueLinks(content, SITE, {
			kind: "weekly",
			slug,
		});
		const readerLinks = collectIssueLinks(content, SITE, {
			kind: "weekly",
			slug,
			forYou,
		});
		expect(readerLinks.map((link) => link.url)).toEqual(tracked);
		expect(readerLinks.slice(0, issueLinks.length)).toEqual(issueLinks);
		expect(
			readerLinks.slice(issueLinks.length).map((link) => link.url)
		).toEqual([`${SITE}/tools/x`, `${SITE}/account/interests`]);
	});
});
