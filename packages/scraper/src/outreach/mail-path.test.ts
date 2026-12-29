/**
 * Outreach mail has one way out: our useSend server, behind the kill
 * switch, and the switch starts on. The provider here is the one the server
 * builds, with a fake fetch that records every request, so nothing reaches
 * a network.
 */
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type OutreachEnv, outreachConfigFromEnv } from "./config.ts";
import { KillSwitchError, outreachMailProvider } from "./kill-switch.ts";
import { USESEND_TEST_ENV } from "./memory-fixtures.ts";
import { createMemoryOutreachStore } from "./memory-store.ts";
import type { FetchLike, MailProvider, OutgoingEmail } from "./usesend.ts";

const APPROVED_ENV: OutreachEnv = {
	...USESEND_TEST_ENV,
	OUTREACH_SENDING_APPROVED: "true",
};
const REPO_ROOT = join(import.meta.dir, "../../../..");
/** Every place outreach code lives, from the repo root. */
const OUTREACH_SOURCES = [
	"packages/scraper/src/outreach",
	"packages/api/src/lib/outreach",
	"packages/api/src/routes/admin-outreach.ts",
	"packages/api/src/routes/outreach-opt-out.ts",
	"packages/api/src/routes/outreach-webhooks.ts",
	"apps/web/app/admin/outreach",
];
const SOURCE_FILE_RE = /\.tsx?$/;
const TEST_FILE_RE = /\.test\.tsx?$/;
const RESEND_USE_RE =
	/from\s+["'](?:resend|@react-email\/[^"']+)["']|api\.resend\.com|RESEND_[A-Z_]+/;

interface RecordedRequest {
	body: Record<string, unknown> | null;
	method: string;
	url: string;
}

const email: OutgoingEmail = {
	from: '"Jia Wei, Update Night" <jiawei@hello.updatenight.com>',
	headers: {},
	idempotencyKey: "outreach-first-1",
	inReplyToId: null,
	replyTo: "jiawei@hello.updatenight.com",
	subject: "Example on Update Night",
	text: "Hello",
	to: "founder@example-labs.dev",
};

/** The server's provider for these settings, over a recording fetch. */
async function serverProvider(env: OutreachEnv, sendingEnabled?: boolean) {
	const memory = createMemoryOutreachStore();
	if (sendingEnabled !== undefined) {
		await memory.store.updateState({ sendingEnabled });
	}
	const requests: RecordedRequest[] = [];
	const fetchImpl: FetchLike = (url, init) => {
		requests.push({
			body: typeof init.body === "string" ? JSON.parse(init.body) : null,
			method: init.method ?? "GET",
			url,
		});
		return Promise.resolve(Response.json({ emailId: `us-${requests.length}` }));
	};
	const provider = outreachMailProvider({
		config: outreachConfigFromEnv(env),
		fetchImpl,
		store: memory.store,
	});
	return { provider, requests };
}

function present(provider: MailProvider | null): MailProvider {
	if (!provider) {
		throw new Error("expected a useSend provider");
	}
	return provider;
}

function sourceFiles(path: string): string[] {
	const full = join(REPO_ROOT, path);
	if (SOURCE_FILE_RE.test(path)) {
		return [full];
	}
	return readdirSync(full, { recursive: true })
		.map(String)
		.filter((name) => SOURCE_FILE_RE.test(name) && !TEST_FILE_RE.test(name))
		.map((name) => join(full, name));
}

describe("outreach sending is off by default", () => {
	it("makes no request with only the useSend values set", async () => {
		const { provider, requests } = await serverProvider(USESEND_TEST_ENV);

		await expect(present(provider).send(email)).rejects.toBeInstanceOf(
			KillSwitchError
		);
		expect(requests).toEqual([]);
	});

	it("makes no request with approval while the kill switch keeps its default", async () => {
		const { provider, requests } = await serverProvider(APPROVED_ENV);

		await expect(present(provider).send(email)).rejects.toBeInstanceOf(
			KillSwitchError
		);
		expect(requests).toEqual([]);
	});

	it("makes no request with the kill switch off but no approval on the server", async () => {
		const { provider, requests } = await serverProvider(USESEND_TEST_ENV, true);

		await expect(present(provider).send(email)).rejects.toBeInstanceOf(
			KillSwitchError
		);
		expect(requests).toEqual([]);
	});
});

describe("outreach mail goes through useSend only", () => {
	it("has no provider at all without both useSend values", async () => {
		const settings: OutreachEnv[] = [
			{},
			{ OUTREACH_SENDING_APPROVED: "true" },
			{ OUTREACH_USESEND_URL: "https://usesend.test" },
			{ OUTREACH_USESEND_API_KEY: "test-key" },
			// A Resend key on the server changes nothing.
			{
				OUTREACH_SENDING_APPROVED: "true",
				RESEND_API_KEY: "re_test",
			} as OutreachEnv,
		];
		for (const env of settings) {
			const { provider } = await serverProvider(env, true);
			expect(provider).toBeNull();
		}
	});

	it("posts to the useSend server, plain text only, once approved and switched on", async () => {
		const { provider, requests } = await serverProvider(APPROVED_ENV, true);

		await expect(present(provider).send(email)).resolves.toEqual({
			providerId: "us-1",
		});
		expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
			"POST https://usesend.test/api/v1/emails",
		]);
		expect(requests[0]?.url).not.toContain("resend");
		expect(requests[0]?.body?.to).toBe(email.to);
		expect(requests[0]?.body?.html).toBeUndefined();
	});

	it("has no Resend import, address or key anywhere in the outreach code", () => {
		const files = OUTREACH_SOURCES.flatMap(sourceFiles);
		expect(files.length).toBeGreaterThan(40);
		const offenders = files.filter((file) =>
			RESEND_USE_RE.test(readFileSync(file, "utf8"))
		);
		expect(offenders).toEqual([]);
	});
});
