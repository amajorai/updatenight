import { describe, expect, test } from "bun:test";
import { type FeedStory, feedFromUrl } from "../auto/feeds.ts";
import { FIXED_NOW, fakeDeps } from "../bulk/fake-store.ts";
import { joinRepeats } from "./repeat-sources.ts";

const LEAD = {
	postedAt: FIXED_NOW,
	sourceName: "Acme",
	sourceUrl: "https://acme.dev/blog/rocket-3",
	status: "published",
	summary: "Acme released Rocket 3, its build tool for TypeScript projects.",
	title: "Acme releases Rocket 3 build tool",
};

function repeat(
	url: string,
	title: string,
	publishedAt = FIXED_NOW
): FeedStory {
	const feed = feedFromUrl("https://press.example/feed.xml");
	if (!feed) {
		throw new Error("no feed");
	}
	return {
		feed: { ...feed, name: "Example Press" },
		item: { publishedAt, summary: LEAD.summary, title, url },
	};
}

const PRESS = repeat(
	"https://press.example/rocket",
	"Rocket 3 build tool: Acme releases it today"
);

function setup() {
	const fake = fakeDeps();
	const id = fake.News.seed(LEAD);
	// Other news, so the words of the story weigh something.
	for (const title of ["Orbit database adds vectors", "Lumen model opens up"]) {
		fake.News.seed({
			...LEAD,
			sourceUrl: `https://other.example/${title.length}`,
			summary: `${title} for everyone.`,
			title,
		});
	}
	const extras = () => fake.News.byId(id)?.extraSources;
	return { ...fake, extras, id };
}

describe("joinRepeats", () => {
	test("lists the outlet of a dropped repeat under the story", async () => {
		const { deps, extras } = setup();
		expect(await joinRepeats(deps, [PRESS])).toBe(1);
		expect(extras()).toEqual([
			{ name: "Example Press", postedAt: FIXED_NOW, url: PRESS.item.url },
		]);
	});

	test("adds an outlet once, also on the next run", async () => {
		const { deps, extras } = setup();
		const second = repeat("https://press.example/again", PRESS.item.title);
		expect(await joinRepeats(deps, [PRESS, second])).toBe(1);
		expect(await joinRepeats(deps, [PRESS, second])).toBe(0);
		expect(extras()).toHaveLength(1);
	});

	test("never adds the outlet of the story itself", async () => {
		const { deps, extras } = setup();
		const own = repeat("https://www.acme.dev/changelog", LEAD.title);
		expect(await joinRepeats(deps, [own])).toBe(0);
		expect(extras()).toBeUndefined();
	});

	test("leaves out another story, an old one and a stored link", async () => {
		const { deps, extras, RawSource } = setup();
		const other = repeat("https://press.example/x", "Lumen raises new money");
		const old = repeat(
			"https://press.example/old",
			PRESS.item.title,
			new Date(FIXED_NOW.getTime() - 4 * 24 * 3_600_000)
		);
		expect(await joinRepeats(deps, [other, old])).toBe(0);
		RawSource.seed({ kind: "feed", url: PRESS.item.url });
		expect(await joinRepeats(deps, [PRESS])).toBe(0);
		expect(extras()).toBeUndefined();
	});
});
