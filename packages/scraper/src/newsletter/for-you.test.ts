import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import {
	type ActivitySignal,
	buildProfile,
	type InterestProfile,
} from "@updatenight/db/for-you/weights";
import type { InterestTopicId } from "@updatenight/types/interests";
import type { IssueContent } from "@updatenight/types/newsletter";
import {
	basisLine,
	type CandidateEntryRow,
	type CandidateNewsRow,
	candidatesFrom,
	FOR_YOU_PICKS,
	MAX_PICKS_PER_TOPIC,
	pickForReader,
	readerProfile,
} from "./for-you.ts";
import { SITE, weeklyContentFixture } from "./select-fixtures.ts";
import { type RenderLinks, renderIssue } from "./template.ts";

const NOW = new Date("2026-12-06T00:00:00Z");

function profile(input: {
	mode?: "auto" | "picked";
	saves?: ActivitySignal[];
	topics?: InterestTopicId[];
	views?: ActivitySignal[];
}): InterestProfile {
	return buildProfile({
		interests: {
			topics: input.topics ?? [],
			kinds: [],
			mode: input.mode ?? "auto",
		},
		now: NOW,
		saves: input.saves ?? [],
		views: input.views ?? [],
	});
}

function save(
	entryId: string,
	name: string,
	topics: InterestTopicId[]
): ActivitySignal {
	return { at: NOW, entryId, kind: "tool", name, topics };
}

/** The weekly fixture, its tools and stories filed under real categories. */
function issue(): {
	content: IssueContent;
	entries: CandidateEntryRow[];
	news: CandidateNewsRow[];
} {
	const content = weeklyContentFixture();
	const toolCategories = [
		["Design"],
		["DevOps"],
		["Design", "UI Components"],
		["Databases"],
		["Design"],
		["Security"],
	];
	const newsTopics = [
		["agents"],
		["design"],
		["databases"],
		["security"],
		["devops"],
		["claude code"],
		["frontend"],
	];
	return {
		content,
		entries: content.tools.map((tool, index) => ({
			_id: tool.entryId,
			kind: tool.kind,
			categories: toolCategories[index] ?? [],
		})),
		news: content.news.map((story, index) => ({
			_id: story.newsId,
			topics: newsTopics[index] ?? [],
			relatedEntries: index === 4 ? [{ toString: () => "e-saved" }] : [],
		})),
	};
}

function candidates() {
	const { content, entries, news } = issue();
	return candidatesFrom(content, entries, news);
}

describe("candidatesFrom", () => {
	it("files each pick of the issue under the topics of its row", () => {
		const { content } = issue();
		const found = candidates();
		expect(found.tools.length).toBe(content.tools.length);
		expect(found.stories.length).toBe(content.news.length);
		expect(found.tools[0]?.topics).toEqual(["design"]);
		expect(found.tools[2]?.topics).toEqual(["ui-components", "design"]);
		expect(found.stories[0]?.topics).toEqual(["ai-agents"]);
		expect(found.stories[4]?.relatedEntryIds).toEqual(["e-saved"]);
	});

	it("keeps a pick whose row is gone, matching nothing", () => {
		const { content } = issue();
		const found = candidatesFrom(content, [], []);
		expect(found.tools.every((tool) => tool.topics.length === 0)).toBe(true);
	});
});

describe("pickForReader", () => {
	it("picks the best fits of the issue, each with its reason and the basis", () => {
		const picks = pickForReader(
			candidates(),
			profile({ topics: ["security"] }),
			FOR_YOU_PICKS.weekly
		);
		expect(picks.stories.map((story) => story.reason)).toEqual([
			"Matches security and privacy",
		]);
		expect(picks.tools.map((tool) => tool.reason)).toEqual([
			"Matches security and privacy",
		]);
		expect(picks.basis).toBe("From security and privacy.");
		// The picks are the issue's own, with their words and links.
		const { content } = issue();
		expect(picks.tools[0]).toEqual({
			...(content.tools[5] as IssueContent["tools"][number]),
			reason: "Matches security and privacy",
		});
	});

	it("holds at most `size` picks and at most two of one topic", () => {
		const picks = pickForReader(
			candidates(),
			profile({ topics: ["design"] }),
			5
		);
		const all = [...picks.stories, ...picks.tools];
		expect(all.length).toBeLessThanOrEqual(5);
		expect(all.length).toBe(MAX_PICKS_PER_TOPIC);
		const small = pickForReader(
			candidates(),
			profile({ topics: ["design", "databases", "security"] }),
			FOR_YOU_PICKS.daily
		);
		expect(small.stories.length + small.tools.length).toBe(FOR_YOU_PICKS.daily);
	});

	it("names the reader's own save, and never picks the saved tool itself", () => {
		const { content } = issue();
		const savedTool = content.tools[3] as IssueContent["tools"][number];
		const reader = profile({
			saves: [
				save(savedTool.entryId, savedTool.name, ["databases"]),
				save("e-saved", "Cursor", ["coding-assistants"]),
			],
		});
		const picks = pickForReader(candidates(), reader, 3);
		const reasons = [...picks.stories, ...picks.tools].map(
			(pick) => pick.reason
		);
		expect(reasons).toContain("Because you saved Cursor");
		expect(reasons).toContain(`Because you saved ${savedTool.name}`);
		expect(picks.tools.map((tool) => tool.entryId)).not.toContain(
			savedTool.entryId
		);
		expect(picks.basis).toBe("From what you save and read on Update Night.");
	});

	it("holds a story and a tool when both fit, even when tools fit more", () => {
		// Tool 1 is DevOps; story 4 is DevOps and story 0 is about agents.
		const reader = profile({ topics: ["devops", "ai-agents"] });
		const picks = pickForReader(candidates(), reader, 3);
		expect(picks.stories.length).toBeGreaterThan(0);
		expect(picks.tools.length).toBeGreaterThan(0);
		const one = pickForReader(candidates(), reader, 1);
		expect(one.stories.length + one.tools.length).toBe(1);
	});

	it("leaves the block out for a reader who only looked around", () => {
		const reader = profile({ views: [save("e-x", "Figma", ["design"])] });
		const picks = pickForReader(candidates(), reader, 3);
		expect(picks).toEqual({ stories: [], tools: [] });
	});

	it("gives the same picks for the same reader and issue", () => {
		const reader = profile({ topics: ["design", "ai-agents"] });
		expect(pickForReader(candidates(), reader, 3)).toEqual(
			pickForReader(candidates(), reader, 3)
		);
	});

	it("never names one reader's save in another reader's picks", () => {
		const ada = profile({ saves: [save("e-saved", "Cursor", ["devops"])] });
		const bob = profile({ topics: ["devops"] });
		const adaText = JSON.stringify(pickForReader(candidates(), ada, 3));
		const bobText = JSON.stringify(pickForReader(candidates(), bob, 3));
		expect(adaText).toContain("Because you saved Cursor");
		expect(bobText).not.toContain("Cursor");
	});
});

describe("basisLine", () => {
	it("names the ticked topics and whether saves count", () => {
		expect(basisLine(profile({ topics: ["ai-agents"], mode: "picked" }))).toBe(
			"From AI agents."
		);
		expect(
			basisLine(profile({ topics: ["ai-agents", "mcp"], mode: "picked" }))
		).toBe("From AI agents and MCP servers.");
		expect(
			basisLine(
				profile({
					topics: ["ai-agents"],
					saves: [save("e1", "Cursor", ["coding-assistants"])],
				})
			)
		).toBe("From AI agents and what you save.");
		expect(
			basisLine(
				profile({ topics: ["ai-agents", "mcp", "design"], mode: "picked" })
			)
		).toBe("From AI agents, MCP servers and 1 more of your topics.");
	});
});

describe("readerProfile", () => {
	it("is null for a reader without an account, with no database read", async () => {
		expect(await readerProfile(null, NOW)).toBeNull();
		expect(await readerProfile("not-an-account", NOW)).toBeNull();
	});
});

describe("the picks in the email", () => {
	it("render as the Picked for you block with each reason", async () => {
		const { content } = issue();
		const picks = pickForReader(
			candidates(),
			profile({ topics: ["security"] }),
			3
		);
		const links: RenderLinks = {
			siteUrl: SITE,
			webViewUrl: `${SITE}/newsletter/2026-12-05`,
			upgradeUrl: `${SITE}/pricing`,
			unsubscribeUrl: `${SITE}/newsletter/unsubscribe?token=abc`,
			preferencesUrl: `${SITE}/newsletter/preferences?token=abc`,
			openPixelUrl: null,
			track: (url) => url,
		};
		const rendered = await renderIssue(
			{ content, kind: "weekly", periodKey: "2026-12-05", forYou: picks },
			links
		);
		expect(rendered.html).toContain("Picked for you");
		expect(rendered.html).toContain("Matches security and privacy");
		expect(rendered.html).toContain("From security and privacy.");
		expect(rendered.text).toContain("Matches security and privacy");
		const general = await renderIssue(
			{
				content,
				kind: "weekly",
				periodKey: "2026-12-05",
				forYou: { stories: [], tools: [] },
			},
			links
		);
		expect(general.html).not.toContain("Picked for you");
	});
});
