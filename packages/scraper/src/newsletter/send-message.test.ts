import { describe, expect, it } from "bun:test";
import { plainLinks } from "./links.ts";
import { issueMessage, ONE_CLICK_POST } from "./send-message.ts";
import { SAMPLE_CONTENT, SETTINGS } from "./send-store.fixtures.ts";

const ONE_CLICK_URL = `${SETTINGS.apiUrl}/api/newsletter/u/token`;

function message(oneClickUnsubscribeUrl: string | null, test = false) {
	return issueMessage({
		idempotencyKey: "key-1",
		issue: {
			content: SAMPLE_CONTENT,
			kind: "weekly",
			periodKey: "2026-12-05",
		},
		links: plainLinks(SETTINGS, "weekly-2026-12-05"),
		oneClickUnsubscribeUrl,
		settings: SETTINGS,
		to: "auth-test@updatenight.com",
		...(test ? { test } : {}),
	});
}

describe("issueMessage", () => {
	it("carries the one-click unsubscribe headers of RFC 8058", async () => {
		const sent = await message(ONE_CLICK_URL);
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

	it("asks for no post on a test email, and marks its subject", async () => {
		const sent = await message(null, true);
		expect(sent.headers).toEqual({
			"List-Unsubscribe": `<${SETTINGS.siteUrl}/newsletter>`,
		});
		expect(sent.subject).toBe(`[Test] ${SAMPLE_CONTENT.subject}`);
	});
});
