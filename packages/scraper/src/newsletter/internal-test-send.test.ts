import "./select-test-env.ts";
import { describe, expect, it } from "bun:test";
import {
	type InternalTestSendDeps,
	NO_ISSUE_TO_TEST,
	runInternalTestSend,
	TEST_SEND_USAGE,
} from "./internal-test-send.ts";
import {
	KeyedProvider,
	MemorySendStore,
	TOKEN_SECRET,
} from "./send-store.fixtures.ts";
import {
	NO_TEST_RECIPIENTS,
	NOT_A_TEST_RECIPIENT,
	testRecipients,
} from "./test-recipients.ts";
import { sendIssueTest, TEST_ADDRESS_REFUSED } from "./test-send.ts";

const LISTED = "auth-test@example.com";

// Neither switch is set: the internal test send needs neither.
const ENV = {
	NODE_ENV: "test",
	NEWSLETTER_TOKEN_SECRET: TOKEN_SECRET,
	NEWSLETTER_TEST_RECIPIENTS: ` ${LISTED.toUpperCase()} , ops@example.org`,
	NEWSLETTER_USESEND_API_KEY: "us_test",
};

/** A run on the in-memory store and provider, with what it printed. */
function setup(options: { issue?: boolean } = {}) {
	const store = new MemorySendStore();
	const issue = options.issue === false ? null : store.addIssue();
	const provider = new KeyedProvider();
	const lines: string[] = [];
	let loaded = 0;
	let drafts = 0;
	const deps: InternalTestSendDeps = {
		connect: () => Promise.resolve(),
		makeWeeklyDraft: () => {
			drafts++;
			const made = store.addIssue();
			return Promise.resolve({ issueId: made.id, status: "made" });
		},
		newestIssueId: () => Promise.resolve(issue?.id ?? null),
		send: (issueId, to) =>
			sendIssueTest(issueId, to, { env: ENV, provider, store }),
	};
	const run = (argv: string[], env: Record<string, string> = ENV) =>
		runInternalTestSend(argv, {
			env,
			log: (line) => lines.push(line),
			loadDeps: () => {
				loaded++;
				return Promise.resolve(deps);
			},
		});
	return {
		deps,
		drafts: () => drafts,
		issue,
		lines,
		loaded: () => loaded,
		provider,
		run,
		store,
	};
}

describe("the internal test send", () => {
	it("refuses an address that is not on the list, before the database", async () => {
		const { lines, loaded, provider, run } = setup();
		expect(await run(["--to", "someone@example.net"])).toBe(1);
		expect(lines.join("\n")).toContain(NOT_A_TEST_RECIPIENT);
		expect(loaded()).toBe(0);
		expect(provider.handovers).toBe(0);
	});

	it("refuses every address while the list is empty or unset", async () => {
		const { lines, loaded, provider, run } = setup();
		const { NEWSLETTER_TEST_RECIPIENTS: _unset, ...unset } = ENV;
		expect(await run(["--to", LISTED], unset)).toBe(1);
		expect(
			await run(["--to", LISTED], { ...ENV, NEWSLETTER_TEST_RECIPIENTS: " , " })
		).toBe(1);
		expect(lines).toHaveLength(2);
		for (const line of lines) {
			expect(line).toContain(NO_TEST_RECIPIENTS);
		}
		expect(loaded()).toBe(0);
		expect(provider.handovers).toBe(0);
	});

	it("sends one email to a listed address with the one-click headers and footer link", async () => {
		const { issue, lines, provider, run } = setup();
		expect(await run(["--to", LISTED])).toBe(0);
		expect(provider.handovers).toBe(1);
		const [message] = [...provider.delivered.values()];
		expect(message?.to).toBe(LISTED);
		const header = message?.headers["List-Unsubscribe"] ?? "";
		expect(header).toStartWith(
			"<https://api.updatenight.com/api/newsletter/u/"
		);
		expect(message?.headers["List-Unsubscribe-Post"]).toBe(
			"List-Unsubscribe=One-Click"
		);
		const token = header.slice(header.lastIndexOf("/") + 1, -1);
		const footer = `https://app.updatenight.com/newsletter/unsubscribe?token=${token}`;
		expect(message?.html).toContain(footer);
		expect(message?.text).toContain(footer);
		const [key] = [...provider.delivered.keys()];
		expect(lines).toEqual([
			`newsletter test-send: issue ${issue?.id} sent to ${LISTED}, provider id id-${key}`,
		]);
		// Nothing secret is printed.
		expect(lines.join("\n")).not.toContain(TOKEN_SECRET);
		expect(lines.join("\n")).not.toContain(token);
		expect(lines.join("\n")).not.toContain("us_test");
	});

	it("refuses a listed address whose reader bounced", async () => {
		const { lines, provider, run, store } = setup();
		const reader = store.addReader({ status: "bounced" });
		reader.email = LISTED;
		expect(await run(["--to", LISTED])).toBe(1);
		expect(lines.join("\n")).toContain(TEST_ADDRESS_REFUSED);
		expect(provider.handovers).toBe(0);
	});

	it("makes the weekly draft when there is no issue, a draft only", async () => {
		const { drafts, lines, provider, run, store } = setup({ issue: false });
		expect(await run(["--to", LISTED])).toBe(0);
		expect(drafts()).toBe(1);
		expect(lines[0]).toStartWith("newsletter test-send: made the weekly draft");
		const [made] = [...store.issues.values()];
		expect(made?.status).toBe("draft");
		expect(store.deliveries).toHaveLength(0);
		expect(provider.handovers).toBe(1);
	});

	it("says so when the weekly draft had too few picks", async () => {
		const { deps, lines, provider, run } = setup({ issue: false });
		deps.makeWeeklyDraft = () =>
			Promise.resolve({ issueId: "e".repeat(24), status: "empty" });
		expect(await run(["--to", LISTED])).toBe(1);
		expect(lines.join("\n")).toContain(NO_ISSUE_TO_TEST);
		expect(provider.handovers).toBe(0);
	});

	it("needs the token secret and the provider as any send does", async () => {
		const { loaded, run } = setup();
		const { NEWSLETTER_USESEND_API_KEY: _key, ...noKey } = ENV;
		const { NEWSLETTER_TOKEN_SECRET: _secret, ...noSecret } = ENV;
		expect(await run(["--to", LISTED], noKey)).toBe(1);
		expect(await run(["--to", LISTED], noSecret)).toBe(1);
		expect(loaded()).toBe(0);
	});

	it("prints the usage for --help without env, and refuses other arguments", async () => {
		const { lines, loaded, run } = setup();
		expect(await run(["--help"], {})).toBe(0);
		expect(lines[0]).toBe(TEST_SEND_USAGE);
		expect(await run([], ENV)).toBe(1);
		expect(await run(["--to", LISTED, "--to", "ops@example.org"])).toBe(1);
		expect(await run(["--cc", LISTED])).toBe(1);
		expect(loaded()).toBe(0);
	});

	it("names an unexpected failure by its class only", async () => {
		const { deps, lines, run } = setup();
		deps.connect = () =>
			Promise.reject(
				new Error("connect failed for mongodb://user:secret@db.example.com")
			);
		expect(await run(["--to", LISTED])).toBe(1);
		expect(lines.join("\n")).not.toContain("secret");
		expect(lines[0]).toContain("failed with Error");
	});
});

describe("testRecipients", () => {
	it("keeps the valid addresses, normalised, each once", () => {
		expect(
			testRecipients({
				NEWSLETTER_TEST_RECIPIENTS:
					"A@Example.com, a@example.com ,not an address,,b@example.org",
			})
		).toEqual(["a@example.com", "b@example.org"]);
		expect(testRecipients({})).toEqual([]);
	});
});
