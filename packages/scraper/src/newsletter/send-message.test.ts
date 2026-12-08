import { describe, expect, it } from "bun:test";
import { plainLinks } from "./links.ts";
import { ONE_CLICK_POST } from "./list-headers.ts";
import { issueMessage } from "./send-message.ts";
import { SAMPLE_CONTENT, SETTINGS } from "./send-store.fixtures.ts";

const ONE_CLICK_URL = `${SETTINGS.apiUrl}/api/newsletter/u/token`;

function message(test = false) {
	return issueMessage({
		idempotencyKey: "key-1",
		issue: {
			content: SAMPLE_CONTENT,
			kind: "weekly",
			periodKey: "2026-12-05",
		},
		links: plainLinks(SETTINGS, "weekly-2026-12-05"),
		oneClickUnsubscribeUrl: ONE_CLICK_URL,
		settings: SETTINGS,
		to: "auth-test@updatenight.com",
		...(test ? { test } : {}),
	});
}

describe("issueMessage", () => {
	it("carries the one-click unsubscribe headers of RFC 8058", async () => {
		const sent = await message();
		expect(sent.headers).toEqual({
			"List-Unsubscribe": `<${ONE_CLICK_URL}>`,
			"List-Unsubscribe-Post": ONE_CLICK_POST,
		});
		expect(ONE_CLICK_POST).toBe("List-Unsubscribe=One-Click");
		expect(sent.from).toBe(SETTINGS.from);
		expect(sent.replyTo).toBe(SETTINGS.replyTo);
		expect(sent.idempotencyKey).toBe("key-1");
		expect(sent.html).toContain(SAMPLE_CONTENT.subject);
		expect(sent.text).toContain(SAMPLE_CONTENT.subject);
	});

	it("marks the subject of a test email and keeps its headers", async () => {
		const sent = await message(true);
		expect(sent.headers).toEqual({
			"List-Unsubscribe": `<${ONE_CLICK_URL}>`,
			"List-Unsubscribe-Post": ONE_CLICK_POST,
		});
		expect(sent.subject).toBe(`[Test] ${SAMPLE_CONTENT.subject}`);
	});
});
