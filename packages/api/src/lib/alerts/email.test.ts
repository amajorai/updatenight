import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	alertTokenPurpose,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import type { EmailAlertsConfig } from "./config.ts";
import {
	type AlertMailDeps,
	alertUnsubscribePageUrl,
	alertWayOut,
	mailFollow,
	mailReply,
} from "./email.ts";

const CONFIG: EmailAlertsConfig = {
	keys: { current: "alert-mail-test-secret-0123456789abcdef" },
	publicApiUrl: "https://api.updatenight.com",
	siteUrl: "https://app.updatenight.com",
};
const NOW = new Date("2026-12-30T10:00:00.000Z");
const OWNER = "a00000000000000000000001";
const ADDRESS = "ada@example.com";
const ONE_CLICK_URL =
	/^<https:\/\/api\.updatenight\.com\/api\/alerts\/email\/u\/([^/>]+)>$/;
const REPLY = {
	actorName: "Grace Lin",
	ownerId: OWNER,
	postId: "6757c0ffee0000000000abcd",
	text: "Nice work",
};
const FOLLOW = {
	actorHandle: "grace",
	actorHeadline: "Builds tools",
	actorId: "a00000000000000000000002",
	actorName: "Grace Lin",
	ownerId: OWNER,
	ownHandle: "ada",
};

let order: string[] = [];
let lines: string[] = [];
beforeEach(() => {
	order = [];
	lines = [];
});

function setup(overrides: Partial<AlertMailDeps> = {}) {
	const sendFollow = mock<AlertMailDeps["sendFollow"]>(() => {
		order.push("send");
		return Promise.resolve({ id: "em_1", status: "sent" });
	});
	const sendReply = mock<AlertMailDeps["sendReply"]>(() => {
		order.push("send");
		return Promise.resolve({ id: "em_2", status: "sent" });
	});
	const deps: AlertMailDeps = {
		config: () => CONFIG,
		log: (line) => lines.push(line),
		now: () => NOW,
		readAccount: () => {
			order.push("account");
			return Promise.resolve({
				banned: false,
				email: ADDRESS,
				verified: true,
			});
		},
		readEmailOff: () => {
			order.push("setting");
			return Promise.resolve([]);
		},
		sendFollow,
		sendReply,
		...overrides,
	};
	return { deps, sendFollow, sendReply };
}

describe("the follow and reply mails", () => {
	it("mail a reply with a signed way out of reply mails only", async () => {
		const { deps, sendReply } = setup();
		expect(await mailReply(REPLY, deps)).toBe(true);
		const [mail, options] = sendReply.mock.calls[0] ?? [];
		expect(mail).toMatchObject({
			postId: REPLY.postId,
			replierName: "Grace Lin",
			replyText: "Nice work",
			to: ADDRESS,
		});
		expect(options?.idempotencyKey).toBe(`reply:${REPLY.postId}:${OWNER}`);
		const headers: Record<string, string> = mail?.wayOut.headers ?? {};
		expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
		const token = ONE_CLICK_URL.exec(headers["List-Unsubscribe"] ?? "")?.[1];
		const reads = (kind: "follow" | "reply") =>
			verifyNewsletterToken(CONFIG.keys, token, alertTokenPurpose(kind), NOW);
		const verdict = reads("reply");
		expect(verdict.ok && verdict.claims.id).toBe(OWNER);
		expect(reads("follow").ok).toBe(false);
		expect(mail?.wayOut.pageUrl).toStartWith(
			"https://app.updatenight.com/alerts/unsubscribe?token="
		);
	});

	it("mail a new follower once a day at most", async () => {
		const { deps, sendFollow } = setup();
		expect(await mailFollow(FOLLOW, deps)).toBe(true);
		const [mail, options] = sendFollow.mock.calls[0] ?? [];
		expect(mail).toMatchObject({
			followerHandle: "grace",
			followerHeadline: "Builds tools",
			followerName: "Grace Lin",
			ownHandle: "ada",
			to: ADDRESS,
		});
		expect(options?.idempotencyKey).toBe(
			`follow:${FOLLOW.actorId}:${OWNER}:2026-12-30`
		);
	});

	it("check the setting right before the mail goes out", async () => {
		const { deps } = setup();
		await mailReply(REPLY, deps);
		expect(order).toEqual(["account", "setting", "send"]);
	});

	it("turn off each on its own", async () => {
		const { deps, sendFollow, sendReply } = setup({
			readEmailOff: async () => ["reply"],
		});
		expect(await mailReply(REPLY, deps)).toBe(false);
		expect(await mailFollow(FOLLOW, deps)).toBe(true);
		expect(sendReply).not.toHaveBeenCalled();
		expect(sendFollow).toHaveBeenCalledTimes(1);
	});

	it("go to a confirmed address of an open account only", async () => {
		for (const account of [
			null,
			{ banned: true, email: ADDRESS, verified: true },
			{ banned: false, email: ADDRESS, verified: false },
		]) {
			const { deps, sendReply } = setup({ readAccount: async () => account });
			expect(await mailReply(REPLY, deps)).toBe(false);
			expect(sendReply).not.toHaveBeenCalled();
		}
		expect(lines).toHaveLength(3);
	});

	it("do nothing at all without the keys", async () => {
		const { deps } = setup({ config: () => null });
		expect(await mailReply(REPLY, deps)).toBe(false);
		expect(order).toEqual([]);
	});

	it("never throw, and log no address and no token", async () => {
		const { deps } = setup({
			sendFollow: () => Promise.reject(new TypeError(`no ${ADDRESS}`)),
			sendReply: async () => ({
				reason: "HTTP 500",
				status: "failed",
				statusCode: 500,
			}),
		});
		expect(await mailFollow(FOLLOW, deps)).toBe(false);
		expect(await mailReply(REPLY, deps)).toBe(false);
		expect(lines).toEqual([
			"[alerts] follow mail not sent: TypeError",
			"[alerts] reply mail not sent: HTTP 500",
		]);
	});

	it("lead to the unsubscribe page", () => {
		expect(alertUnsubscribePageUrl(CONFIG.siteUrl)).toBe(
			"https://app.updatenight.com/alerts/unsubscribe"
		);
		const { headers, pageUrl } = alertWayOut(CONFIG, "follow", OWNER);
		const token = ONE_CLICK_URL.exec(headers["List-Unsubscribe"] ?? "")?.[1];
		expect(new URL(pageUrl).searchParams.get("token")).toBe(token ?? "none");
	});
});
