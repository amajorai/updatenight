import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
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
import { sendIssueTest } from "./test-send.ts";

const ENV = {
	NODE_ENV: "test",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	RESEND_KEY: "re_test",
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
		expect(message?.headers).toEqual({
			"List-Unsubscribe": "<https://app.updatenight.com/newsletter>",
		});
		expect(store.deliveries).toHaveLength(0);
		expect(store.issue(issue.id).stats.sent).toBe(0);
	});

	it("gives each test email its own key", async () => {
		const { issue, provider, deps } = setup();
		await sendIssueTest(issue.id, "owner@example.com", deps);
		await sendIssueTest(issue.id, "owner@example.com", deps);
		expect(provider.delivered.size).toBe(2);
	});

	it("says plainly that no provider key is set", async () => {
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
		).toBe("no provider key is set");
	});

	it("refuses without the token secret", async () => {
		const { issue, deps } = setup();
		const env = { NODE_ENV: "test", RESEND_KEY: "re_test" };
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
