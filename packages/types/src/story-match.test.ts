import { describe, expect, test } from "bun:test";
import { StoryMatcher, storyOutlet, storyWords } from "./story-match.ts";

const AT = "2026-12-14T10:00:00Z";

function story(
	id: string,
	title: string,
	outlet: string,
	postedAt = AT,
	summary = ""
) {
	return { id, title, outlet, postedAt, summary };
}

const CORPUS = [
	story(
		"verge",
		"Google launches Skydive, a 3D map explorer for Gemini",
		"theverge.com",
		AT,
		"Skydive lets Gemini users fly through 3D maps of cities."
	),
	story(
		"openai",
		"OpenAI says ChatGPT revenue doubled this quarter",
		"techcrunch.com"
	),
	story("nvidia", "Nvidia ships a new data center GPU", "techcrunch.com"),
	story("canva", "Canva adds Cora, an AI design agent", "theverge.com"),
	story("apple", "Apple updates Final Cut Pro for the iPad", "theverge.com"),
];

describe("StoryMatcher", () => {
	test("matches the same story from another outlet", () => {
		const matcher = new StoryMatcher(CORPUS);
		const match = matcher.findSame(
			story(
				"tc",
				"Google's Skydive turns Gemini into a 3D map explorer",
				"techcrunch.com",
				"2026-12-14T18:00:00Z",
				"Skydive brings 3D maps of cities to Gemini."
			)
		);
		expect(match?.id).toBe("verge");
	});

	test("never matches two stories of one outlet", () => {
		const matcher = new StoryMatcher(CORPUS);
		const match = matcher.findSame(
			story(
				"verge-2",
				"Google launches Skydive, a 3D map explorer for Gemini",
				"theverge.com"
			)
		);
		expect(match).toBeNull();
	});

	test("ignores stories outside the time window", () => {
		const matcher = new StoryMatcher(CORPUS);
		const match = matcher.findSame(
			story(
				"late",
				"Google launches Skydive, a 3D map explorer for Gemini",
				"engadget.com",
				"2026-12-25T10:00:00Z"
			)
		);
		expect(match).toBeNull();
	});

	test("does not match a follow-up about the same product", () => {
		const matcher = new StoryMatcher([
			...CORPUS,
			story(
				"anthropic",
				"Anthropic announces Claude 3.7 Sonnet and Claude Code preview",
				"anthropic.com"
			),
		]);
		const match = matcher.findSame(
			story(
				"windsurf",
				"Windsurf adds Claude 3.7 Sonnet and Claude 3.7 Sonnet (Thinking)",
				"x.com/windsurf_ai"
			)
		);
		expect(match).toBeNull();
	});

	test("does not match different stories about one company", () => {
		const matcher = new StoryMatcher(CORPUS);
		const match = matcher.findSame(
			story("g2", "Google cuts the price of its cloud storage", "engadget.com")
		);
		expect(match).toBeNull();
	});
});

describe("helpers", () => {
	test("storyWords drops stop words and stems plurals", () => {
		expect(storyWords("OpenAI launches new agents for teams")).toEqual([
			"openai",
			"agent",
			"team",
		]);
	});

	test("storyOutlet names the account on sites where anyone posts", () => {
		expect(storyOutlet("https://www.theverge.com/a/b")).toBe("theverge.com");
		expect(storyOutlet("https://x.com/OpenAI/status/1")).toBe("x.com/openai");
	});
});
