import { describe, expect, it, mock } from "bun:test";
import {
	alertTokenPurpose,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import type { EmailAlertsConfig } from "./config.ts";
import { type JobMail, type JobMailDeps, mailJob } from "./job-mail.ts";

const CONFIG: EmailAlertsConfig = {
	keys: { current: "job-mail-test-secret-0123456789abcdef" },
	publicApiUrl: "https://api.updatenight.com",
	siteUrl: "https://app.updatenight.com",
};
const NOW = new Date("2026-12-30T10:00:00.000Z");
const OWNER = "a00000000000000000000001";
const MAIL: JobMail = {
	companyName: "Acme",
	jobId: "64b7f0c2a1b2c3d4e5f60718",
	ownerId: OWNER,
	reasons: ["Your skills include Go"],
	slug: "platform-engineer-a1b2c3",
	title: "Platform engineer",
};

function setup(overrides: Partial<JobMailDeps> = {}) {
	const sendJob = mock<JobMailDeps["sendJob"]>(() =>
		Promise.resolve({ id: "em_1", status: "sent" })
	);
	const deps: JobMailDeps = {
		config: () => CONFIG,
		log: () => undefined,
		readAccount: async () => ({
			banned: false,
			email: "ada@example.com",
			verified: true,
		}),
		readEmailOff: async () => [],
		sendJob,
		...overrides,
	};
	return { deps, sendJob };
}

describe("the mail about a new job", () => {
	it("has one key per job and member and a way out of its own kind", async () => {
		const { deps, sendJob } = setup();
		expect(await mailJob(MAIL, deps)).toBe("sent");
		const [mail, options] = sendJob.mock.calls[0] ?? [];
		expect(mail).toMatchObject({
			companyName: "Acme",
			reasons: ["Your skills include Go"],
			slug: MAIL.slug,
			title: "Platform engineer",
			to: "ada@example.com",
		});
		expect(options?.idempotencyKey).toBe(`job:${MAIL.jobId}:${OWNER}`);
		const token = new URL(mail?.wayOut.pageUrl ?? "").searchParams.get("token");
		const reads = (kind: "follow" | "job" | "reply") =>
			verifyNewsletterToken(CONFIG.keys, token, alertTokenPurpose(kind), NOW);
		const verdict = reads("job");
		expect(verdict.ok && verdict.claims.id).toBe(OWNER);
		expect(reads("follow").ok).toBe(false);
		expect(reads("reply").ok).toBe(false);
	});

	it("stays out while it is off for the member, the address or the server", async () => {
		for (const overrides of [
			{ readEmailOff: async () => ["job"] },
			{
				readAccount: async () => ({
					banned: false,
					email: "ada@example.com",
					verified: false,
				}),
			},
			{ config: () => null },
		] satisfies Partial<JobMailDeps>[]) {
			const { deps, sendJob } = setup(overrides);
			expect(await mailJob(MAIL, deps)).toBe("skipped");
			expect(sendJob).not.toHaveBeenCalled();
		}
	});

	it("says when the mail service or the database did not answer", async () => {
		const down = () => Promise.reject(new Error("down"));
		for (const overrides of [
			{ readAccount: down },
			{ sendJob: down },
		] satisfies Partial<JobMailDeps>[]) {
			expect(await mailJob(MAIL, setup(overrides).deps)).toBe("failed");
		}
	});
});
