import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import { verifyNewsletterToken } from "@updatenight/db/newsletter-tokens";
import { NO_TOKEN_SECRET } from "./automation.ts";
import {
	ProviderAnswerLostError,
	ProviderKeyError,
	ProviderUnavailableError,
} from "./provider.ts";
import { NewsletterSendError } from "./send-error.ts";
import {
	KeyedProvider,
	MemorySendStore,
	TOKEN_SECRET,
} from "./send-store.fixtures.ts";
import { sendIssueTest, TEST_ADDRESS_REFUSED } from "./test-send.ts";

const ENV = {
	NODE_ENV: "test",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NEWSLETTER_USESEND_API_KEY: "us_test",
};

function setup() {
	const store = new MemorySendStore();
	const issue = store.addIssue();
	const provider = new KeyedProvider();
	return { store, issue, provider, deps: { env: ENV, provider, store } };
}

async function failure(promise: Promise<unknown>): Promise<string> {
	const error = await promise.catch((caught: unknown) => caught);
	expect(error).toBeInstanceOf(NewsletterSendError);
	return (error as Error).message;
}

describe("sendIssueTest", () => {
	it("sends one email without pixel, tracking, delivery row or send switch", async () => {
		const { store, issue, provider, deps } = setup();
		const answer = await sendIssueTest(issue.id, " Owner@Example.com ", deps);
		expect(answer.providerId).toStartWith("id-test-");
		const [message] = [...provider.delivered.values()];
		expect(message?.to).toBe("owner@example.com");
		expect(message?.subject).toBe(`[Test] ${issue.content.subject}`);
		expect(message?.html).not.toContain("/api/newsletter/o/");
		expect(message?.html).not.toContain("/api/newsletter/c/");
		expect(message?.html).toContain("https://news.example.com/story");
		expect(store.deliveries).toHaveLength(0);
		expect(store.issue(issue.id).stats.sent).toBe(0);
	});

	it("signs its unsubscribe for the address's reader row, made as one that gets nothing", async () => {
		const { store, issue, provider, deps } = setup();
		await sendIssueTest(issue.id, "owner@example.com", deps);
		const reader = store.readers.find(
			(row) => row.email === "owner@example.com"
		);
		expect(reader).toMatchObject({ status: "unsubscribed", weekly: false });
		const [message] = [...provider.delivered.values()];
		const header = message?.headers["List-Unsubscribe"] ?? "";
		expect(header).toStartWith(
			"<https://api.updatenight.com/api/newsletter/u/"
		);
		expect(message?.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
		const token = header.slice(header.lastIndexOf("/") + 1, -1);
		expect(
			verifyNewsletterToken(
				{ current: TOKEN_SECRET },
				token,
				"manage",
				new Date()
			)
		).toMatchObject({ ok: true, claims: { id: reader?.id, deliveryId: null } });
		expect(message?.html).toContain(
			`https://app.updatenight.com/newsletter/unsubscribe?token=${token}`
		);
		// A second test to the same address uses the same row.
		await sendIssueTest(issue.id, "owner@example.com", deps);
		expect(
			store.readers.filter((row) => row.email === "owner@example.com")
		).toHaveLength(1);
	});

	it("refuses an address that bounced, was marked as spam or unsubscribed itself", async () => {
		const { store, issue, provider, deps } = setup();
		const cases = [
			{ status: "bounced", left: false },
			{ status: "complained", left: false },
			{ status: "unsubscribed", left: true },
		] as const;
		for (const [index, row] of cases.entries()) {
			const reader = store.addReader({ status: row.status });
			reader.left = row.left;
			reader.email = `left-${index}@example.com`;
			expect(await failure(sendIssueTest(issue.id, reader.email, deps))).toBe(
				TEST_ADDRESS_REFUSED
			);
		}
		expect(provider.handovers).toBe(0);
		// The row made for a test address is unsubscribed but never left.
		const testRow = store.addReader({ status: "unsubscribed", weekly: false });
		testRow.email = "owner@example.com";
		await sendIssueTest(issue.id, "owner@example.com", deps);
		expect(provider.delivered.size).toBe(1);
	});

	it("gives each test email its own key", async () => {
		const { issue, provider, deps } = setup();
		await sendIssueTest(issue.id, "owner@example.com", deps);
		await sendIssueTest(issue.id, "owner@example.com", deps);
		expect(provider.delivered.size).toBe(2);
	});

	it("says plainly that NEWSLETTER_USESEND_API_KEY is not set", async () => {
		const { issue, deps } = setup();
		const env = { NODE_ENV: "test", NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET };
		expect(
			await failure(
				sendIssueTest(issue.id, "owner@example.com", {
					...deps,
					env,
					provider: undefined,
				})
			)
		).toBe("NEWSLETTER_USESEND_API_KEY is not set");
	});

	it("refuses without the token secret", async () => {
		const { issue, deps } = setup();
		const env = { NODE_ENV: "test", NEWSLETTER_USESEND_API_KEY: "us_test" };
		expect(
			await failure(
				sendIssueTest(issue.id, "owner@example.com", { ...deps, env })
			)
		).toBe(NO_TOKEN_SECRET);
	});

	it("refuses a bad address and an unknown issue", async () => {
		const { issue, deps } = setup();
		expect(await failure(sendIssueTest(issue.id, "not an address", deps))).toBe(
			"The test address is not a valid address"
		);
		expect(
			await failure(sendIssueTest("e".repeat(24), "owner@example.com", deps))
		).toBe("There is no such issue");
	});

	it("turns provider errors into plain words", async () => {
		const { issue, provider, deps } = setup();
		provider.failures.push(
			new ProviderKeyError(
				"Resend refused the key or the sending domain (invalid_api_key)"
			)
		);
		expect(
			await failure(sendIssueTest(issue.id, "owner@example.com", deps))
		).toBe("The email provider refused the key or the sending domain");
		provider.failures.push(
			new ProviderUnavailableError("Resend answered internal_server_error")
		);
		expect(
			await failure(sendIssueTest(issue.id, "owner@example.com", deps))
		).toBe("The email provider could not be reached, try again in a minute");
	});

	it("does not ask for a second test email when the answer was lost", async () => {
		const { issue, provider, deps } = setup();
		// Every test email has a new key, so a blind second try could put two
		// in the inbox.
		provider.failures.push(
			new ProviderAnswerLostError("Resend did not answer in time")
		);
		expect(
			await failure(sendIssueTest(issue.id, "owner@example.com", deps))
		).toBe(
			"The email provider did not answer in time, so the test email may still arrive. Look in the inbox before you send another"
		);
	});
});
