import { describe, expect, it } from "bun:test";
import { plainLinks } from "./links.ts";
import { issueMessage, ONE_CLICK_POST } from "./send-message.ts";
import { SAMPLE_CONTENT, SETTINGS } from "./send-store.fixtures.ts";
import type { ReaderPicks } from "./template-props.ts";

const TITLE = "Picked for you";
const TEXT_TITLE = TITLE.toUpperCase();
const [TOOL] = SAMPLE_CONTENT.tools;
const [STORY] = SAMPLE_CONTENT.news;
if (!(TOOL && STORY)) {
	throw new Error("the sample content has a tool and a story");
}

const PICKS: ReaderPicks = {
	basis: "From developer tools.",
	tools: [{ ...TOOL, reason: "Matches developer tools" }],
	stories: [{ ...STORY, reason: "Matches LLMs and models" }],
};

function message(forYou?: ReaderPicks) {
	return issueMessage({
		idempotencyKey: "key-1",
		issue: {
			content: SAMPLE_CONTENT,
			kind: "weekly",
			periodKey: "2026-12-05",
			...(forYou ? { forYou } : {}),
		},
		links: plainLinks(SETTINGS, "weekly-2026-12-05"),
		oneClickUnsubscribeUrl: `${SETTINGS.apiUrl}/api/newsletter/u/token`,
		settings: SETTINGS,
		to: "reader@example.com",
	});
}

describe("issueMessage with a reader's picks", () => {
	it("puts the block in the html and the plain text", async () => {
		const sent = await message(PICKS);
		expect(sent.html).toContain(TITLE);
		expect(sent.html).toContain("From developer tools.");
		expect(sent.text).toContain(TEXT_TITLE);
		expect(sent.text).toContain("From developer tools.");
		expect(sent.text).toContain("Matches developer tools");
		expect(sent.text).toContain("Matches LLMs and models");
		expect(sent.text).toContain(`${SETTINGS.siteUrl}/account/interests`);
		expect(sent.headers["List-Unsubscribe-Post"]).toBe(ONE_CLICK_POST);
	});

	it("leaves the block out for absent or empty picks", async () => {
		const general = await message();
		const empty = await message({
			basis: "From LLMs.",
			stories: [],
			tools: [],
		});
		for (const sent of [general, empty]) {
			expect(sent.html).not.toContain(TITLE);
			expect(sent.text).not.toContain(TEXT_TITLE);
			expect(sent.text).not.toContain("/account/interests");
		}
		expect(empty.html).toBe(general.html);
		expect(empty.text).toBe(general.text);
	});
});
