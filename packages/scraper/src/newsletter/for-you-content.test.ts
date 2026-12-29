import { describe, expect, it } from "bun:test";
import type { IssueContent } from "@updatenight/types/newsletter";
import {
	FOR_YOU_MIN_PICKS,
	FOR_YOU_SIZE,
	itemFeatures,
	personalContent,
	sampleContent,
	type TasteAction,
	type TasteSignal,
} from "./for-you-content.ts";
import { TEXT_MAX } from "./select-wording.ts";

const NOW = new Date("2026-12-09T02:00:00.000Z");
const DAY_MS = 86_400_000;

function tool(id: string): IssueContent["tools"][number] {
	return {
		entryId: id,
		kind: "tool",
		slug: id,
		name: `Tool ${id}`,
		tagline: "It does one thing.",
		blurb: "It does one thing well.",
		url: `https://app.example.com/tools/${id}`,
	};
}

function story(id: string): IssueContent["news"][number] {
	return {
		newsId: id,
		title: `Story ${id}`,
		blurb: "What happened.",
		sourceName: "Example News",
		sourceUrl: `https://news.example.com/${id}`,
		url: `https://app.example.com/news#${id}`,
		postedAt: "2026-12-07T10:00:00.000Z",
	};
}

/** A pool where the odd items are about agents and the even about design. */
function poolOf(tools: number, news: number) {
	const pool: IssueContent = {
		subject: "Pool",
		preheader: "",
		intro: "Words for everybody.",
		tools: Array.from({ length: tools }, (_, i) => tool(`t${i + 1}`)),
		news: Array.from({ length: news }, (_, i) => story(`n${i + 1}`)),
		trending: [],
	};
	const features = new Map<string, readonly string[]>();
	const about = (index: number) =>
		itemFeatures({ categories: [index % 2 === 0 ? "Agents" : "Design"] });
	for (const [index, item] of pool.tools.entries()) {
		features.set(`entry:${item.entryId}`, about(index));
	}
	for (const [index, item] of pool.news.entries()) {
		features.set(`news:${item.newsId}`, about(index));
	}
	return { features, pool };
}

function signal(
	action: TasteAction,
	category: string,
	extra: Partial<TasteSignal> = {}
): TasteSignal {
	return {
		action,
		at: NOW,
		features: itemFeatures({ categories: [category] }),
		...extra,
	};
}

describe("personalContent", () => {
	it("makes no issue for a member who did nothing yet", () => {
		const { features, pool } = poolOf(10, 10);
		expect(
			personalContent(pool, { features, now: NOW, signals: [] })
		).toBeNull();
	});

	it("makes no issue from an empty pool or from too few picks that fit", () => {
		const signals = [signal("pick", "agents")];
		const empty = poolOf(0, 0);
		expect(
			personalContent(empty.pool, {
				features: empty.features,
				now: NOW,
				signals,
			})
		).toBeNull();
		// Of three tools two are about agents: one short of an issue.
		const few = poolOf(3, 0);
		expect(FOR_YOU_MIN_PICKS).toBe(3);
		expect(
			personalContent(few.pool, { features: few.features, now: NOW, signals })
		).toBeNull();
	});

	it("keeps only what fits the member, and no more than the sizes", () => {
		const { features, pool } = poolOf(30, 20);
		const content = personalContent(pool, {
			features,
			now: NOW,
			signals: [signal("save", "agents")],
		});
		expect(content?.tools.map((item) => item.entryId)).toEqual([
			"t1",
			"t3",
			"t5",
			"t7",
			"t9",
		]);
		expect(content?.tools).toHaveLength(FOR_YOU_SIZE.tools);
		expect(content?.news).toHaveLength(FOR_YOU_SIZE.news);
		expect(content?.intro).toBe("");
		expect(content?.subject).toBe("For you this week: Tool t1 and Tool t3");
		expect(content?.subject.length).toBeLessThanOrEqual(TEXT_MAX.subject);
		expect(content?.preheader.length).toBeLessThanOrEqual(TEXT_MAX.preheader);
	});

	it("leaves out what the member already touched", () => {
		const { features, pool } = poolOf(10, 0);
		const content = personalContent(pool, {
			features,
			now: NOW,
			signals: [signal("save", "agents", { target: "entry:t1" })],
		});
		expect(content?.tools.map((item) => item.entryId)).toEqual([
			"t3",
			"t5",
			"t7",
			"t9",
		]);
	});

	it("listens to not interested, and to a new save more than an old one", () => {
		const { features, pool } = poolOf(10, 0);
		const saves = [
			signal("save", "agents", { at: new Date(NOW.getTime() - 60 * DAY_MS) }),
			signal("save", "design"),
		];
		const first = personalContent(pool, {
			features,
			now: NOW,
			signals: saves,
		})?.tools[0];
		expect(first?.entryId).toBe("t2");
		const without = personalContent(pool, {
			features,
			now: NOW,
			signals: [...saves, signal("not-interested", "design")],
		});
		expect(without?.tools.map((item) => item.entryId)).toEqual([
			"t1",
			"t3",
			"t5",
			"t7",
			"t9",
		]);
	});
});

describe("sampleContent", () => {
	it("shows an admin the shape of the email without anybody's signals", () => {
		const { pool } = poolOf(30, 20);
		const sample = sampleContent(pool);
		expect(sample.tools).toHaveLength(FOR_YOU_SIZE.tools);
		expect(sample.news).toHaveLength(FOR_YOU_SIZE.news);
		expect(sample.intro).toBe("");
	});
});
