import { describe, expect, it } from "bun:test";
import {
	bannedReason,
	cleanSentence,
	cleanText,
	cleanTrendingText,
	cutAtSentence,
	EM_DASH,
	firstSentence,
	issueDate,
	numbersSupported,
	shortCount,
	titleWords,
	wordOverlap,
} from "./select-text.ts";

describe("cleanText", () => {
	it("strips HTML tags and entities", () => {
		expect(cleanText("<p>Fast <b>search</b> &amp; more</p>")).toBe(
			"Fast search & more"
		);
	});

	it("strips markdown marks and keeps link text", () => {
		expect(
			cleanText(
				"## Title\n- **Bold** and _soft_ and `code` [docs](https://x.y)"
			)
		).toBe("Title Bold and soft and code docs");
	});

	it("keeps underscores inside words and the # of language names", () => {
		expect(
			cleanText("GitHub blocks pull_request_target in C# and F# repos")
		).toBe("GitHub blocks pull_request_target in C# and F# repos");
	});

	it("replaces em dashes and drops emoji", () => {
		const text = cleanText(
			`\u{1F9E0} Search ${EM_DASH} fast ${EM_DASH} and local`
		);
		expect(text).toBe("Search, fast, and local");
		expect(text).not.toContain(EM_DASH);
	});

	it("keeps the Latin sentences of a text that mixes scripts", () => {
		expect(
			cleanText(
				"两小时从 0 训出你的 64M 大模型。Train your own 64M LLM from scratch in 2 hours."
			)
		).toBe("Train your own 64M LLM from scratch in 2 hours.");
	});

	it("keeps a version number at the end of a line", () => {
		const subject = "OpenAI agents crack Riemann; Hugging Face ships ARD 1.0";
		expect(cleanText(subject)).toBe(subject);
		expect(cleanText("OpenAI ships GPT-5.5")).toBe("OpenAI ships GPT-5.5");
		expect(cleanText("It fixes most bugs. 100%.")).toBe(
			"It fixes most bugs. 100%."
		);
	});

	it("keeps the Latin sentence when it stands right before the other", () => {
		expect(cleanText("Runs Qwen 3.5 on a laptop.在笔记本上运行模型。")).toBe(
			"Runs Qwen 3.5 on a laptop."
		);
	});

	it("returns an empty string for nothing", () => {
		expect(cleanText(undefined)).toBe("");
		expect(cleanText(null)).toBe("");
	});
});

describe("sentences", () => {
	it("ends a sentence and calms exclamation marks", () => {
		expect(cleanSentence("Ships today!")).toBe("Ships today.");
		expect(cleanSentence("A CLI for agents")).toBe("A CLI for agents.");
	});

	it("takes the first sentence", () => {
		expect(firstSentence("One thing. Another thing.")).toBe("One thing.");
	});

	it("drops the Show HN prefix of a trending row", () => {
		expect(cleanTrendingText("Show HN: A tiny cricket game")).toBe(
			"A tiny cricket game."
		);
	});

	it("cuts at a sentence end under the limit", () => {
		const text =
			"First sentence is here. Second one is a bit longer than that.";
		expect(cutAtSentence(text, 40)).toBe("First sentence is here.");
	});

	it("does not end a sentence at the dot of a version or a name", () => {
		expect(firstSentence("Next.js 16.1 is out. It is faster.")).toBe(
			"Next.js 16.1 is out."
		);
		expect(
			cutAtSentence("Next.js 16.1 is out. It is faster. And smaller.", 36)
		).toBe("Next.js 16.1 is out. It is faster.");
	});

	it("cuts at a whole word when no sentence fits", () => {
		const cut = cutAtSentence("averyveryverylongword another word here", 25);
		expect(cut.length).toBeLessThanOrEqual(25);
		expect(cut.endsWith("…")).toBe(true);
		expect(cut).not.toContain("anoth…");
	});
});

describe("bannedReason", () => {
	it("finds hype words in any case", () => {
		expect(bannedReason("This will Supercharge your agents.")).toContain(
			"Supercharge"
		);
		expect(bannedReason("Time to dive in.")).toContain("dive in");
	});

	it("finds em dashes, exclamation marks, emoji and links", () => {
		expect(bannedReason(`Fast ${EM_DASH} local`)).not.toBeNull();
		expect(bannedReason("Fast and local!")).not.toBeNull();
		expect(bannedReason("Fast \u{1F680}")).not.toBeNull();
		expect(bannedReason("See https://example.com for more.")).toBe(
			"holds a link"
		);
	});

	it("passes plain sentences and words that only contain a banned word", () => {
		expect(
			bannedReason("Indexes code for search. Unlockable is not a word here.")
		).toBeNull();
		expect(bannedReason("A plain, specific sentence.")).toBeNull();
	});
});

describe("numbersSupported", () => {
	it("accepts numbers that are in the facts", () => {
		expect(numbersSupported("Raised $75M in 2026.", "raised $75M, 2026")).toBe(
			true
		);
		expect(numbersSupported("1,240 stars", "1240 stars")).toBe(true);
	});

	it("rejects a number the facts do not hold", () => {
		expect(numbersSupported("Raised $90M.", "raised $75M")).toBe(false);
	});
});

describe("words and labels", () => {
	it("compares titles by their word sets", () => {
		const a = titleWords("OpenAI ships GPT-6, finally!");
		const b = titleWords("openai ships gpt 6 finally");
		expect(wordOverlap(a, b)).toBe(1);
	});

	it("writes the day of an issue out", () => {
		expect(issueDate("2026-12-05")).toContain("5 December 2026");
		expect(issueDate("2026-12-05")).toContain("Saturday");
	});

	it("shortens big counts", () => {
		expect(shortCount(940)).toBe("940");
		expect(shortCount(34_812)).toBe("34.8k");
		expect(shortCount(212_000)).toBe("212k");
	});
});
