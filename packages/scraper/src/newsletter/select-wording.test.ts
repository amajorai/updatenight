import { describe, expect, it } from "bun:test";
import {
	candidatesFixture,
	newsFixture,
	toolFixture,
} from "./select-fixtures.ts";
import {
	headlineCore,
	newsBlurb,
	rulesIntro,
	rulesSubject,
	subjectStoryFirst,
	TEXT_MAX,
	toolBlurb,
	wholeHeadline,
} from "./select-wording.ts";

describe("headlines", () => {
	it("keeps the first clause that stands alone", () => {
		expect(
			headlineCore(
				"Varlock joins Cloudflare to bring schema validation and guardrails to environment variables",
				59
			)
		).toBe("Varlock joins Cloudflare");
	});

	it("skips a clause too short to stand alone", () => {
		expect(headlineCore("Rumors that the model shipped, with notes", 59)).toBe(
			"Rumors that the model shipped"
		);
	});

	it("cuts a long headline at a whole word", () => {
		const core = headlineCore(
			"Rumors that Anthropic model cracked 2048-bit RSA prompt Verge look at research",
			30
		);
		expect(core.length).toBeLessThanOrEqual(30);
		expect(core.endsWith(" ")).toBe(false);
		expect(
			wholeHeadline("Rumors that Anthropic model cracked 2048-bit RSA", 30)
		).toBeNull();
	});
});

describe("rulesSubject", () => {
	it("names the top story and the count of new tools", () => {
		const candidates = candidatesFixture();
		const subject = rulesSubject({
			candidates,
			kind: "weekly",
			news: [
				newsFixture("1", {
					title: "Example Labs ships its runtime to everyone",
				}),
			],
			tools: [],
		});
		expect(subject).toBe("Example Labs ships its runtime, plus 11 new tools");
		expect(subject.length).toBeLessThanOrEqual(TEXT_MAX.subject);
	});

	it("prefers a top story whose headline fits whole over a cut one", () => {
		const subject = rulesSubject({
			candidates: candidatesFixture(),
			kind: "weekly",
			news: [
				newsFixture("1", {
					title:
						"Rumors that a lab model cracked 2048-bit RSA keys prompt a long look at its research",
				}),
				newsFixture("2", {
					title: "GitHub makes its command palette generally available",
				}),
			],
			tools: [],
		});
		expect(subject.startsWith("GitHub makes its command palette")).toBe(true);
	});

	it("names the tools when the period had no news", () => {
		const subject = rulesSubject({
			candidates: candidatesFixture({ news: [] }),
			kind: "daily",
			news: [],
			tools: [
				toolFixture("a", { name: "XERJ" }),
				toolFixture("b", { name: "OpenSRE" }),
			],
		});
		expect(subject).toBe("New this day: XERJ and OpenSRE");
	});
});

describe("blurbs and intro", () => {
	it("adds a sentence of the description to a short tagline", () => {
		const blurb = toolBlurb(toolFixture("a", { tagline: "A search CLI." }));
		expect(blurb).toBe(
			"A search CLI. Indexes code, docs and logs for keyword and vector search."
		);
	});

	it("uses why it matters, else the first sentence of the summary", () => {
		expect(newsBlurb(newsFixture("1"))).toContain("Teams running agents");
		expect(newsBlurb(newsFixture("1", { whyItMatters: "" }))).toBe(
			"Example Labs released version 1 of its runtime."
		);
	});

	it("counts the period in the intro", () => {
		const candidates = candidatesFixture();
		const intro = rulesIntro({
			candidates,
			kind: "weekly",
			news: candidates.news.slice(0, 7),
			tools: candidates.tools.slice(0, 6),
		});
		expect(intro).toContain(
			"11 new entries (6 tools, 3 agent skills and 2 MCP servers)"
		);
		expect(intro).toContain("40 news stories");
		expect(intro).toContain("7 stories and 6 tools");
	});
});

describe("colon headlines", () => {
	it("does not cut a headline at its colon, where the news starts", () => {
		expect(
			wholeHeadline("Hugging Face report: robotics data is now second", 59)
		).toBe("Hugging Face report: robotics data is now second");
	});
});

describe("subjectStoryFirst", () => {
	it("moves the story the subject names to the front", () => {
		const long = newsFixture("1", {
			title:
				"Rumors that a lab model cracked 2048-bit RSA keys prompt a long look at its research",
		});
		const short = newsFixture("2", {
			title: "GitHub makes its command palette generally available",
		});
		const other = newsFixture("3");
		expect(subjectStoryFirst([long, short, other])).toEqual([
			short,
			long,
			other,
		]);
		expect(subjectStoryFirst([other, long])).toEqual([other, long]);
	});
});
