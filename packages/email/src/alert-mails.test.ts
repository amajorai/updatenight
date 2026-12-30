import { afterEach, describe, expect, it, mock } from "bun:test";

// The same values as send.test.ts, so either mock of the env gives them.
const env = {
	EMAIL_FROM: "Update Night <no-reply@updatenight.com>",
	EMAIL_REPLY_TO: "hello@updatenight.com",
	USESEND_API_KEY: "us_test_key_never_real_0123456789",
	USESEND_URL: "https://send.test.local",
};
mock.module("@updatenight/env/server", () => ({ env }));

const { sendFollowAlert, sendJobAlert, sendReplyAlert } = await import(
	"./index.tsx"
);

const TO = "success@simulator.amazonses.com";
const PAGE = "https://site.test/alerts/unsubscribe?token=sample";
const WAY_OUT = {
	headers: {
		"List-Unsubscribe": "<https://api.test/api/alerts/email/u/sample>",
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	},
	pageUrl: PAGE,
};
const realFetch = globalThis.fetch;

function recordSends() {
	const bodies: Record<string, unknown>[] = [];
	globalThis.fetch = ((_url: string, init: RequestInit) => {
		bodies.push(JSON.parse(String(init.body)));
		return Promise.resolve(Response.json({ emailId: "em_1" }));
	}) as typeof fetch;
	return bodies;
}

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("the alert mails", () => {
	it("a follow mail names the follower and carries both ways out", async () => {
		const bodies = recordSends();
		const result = await sendFollowAlert({
			followerHandle: "grace",
			followerName: "Grace Lin",
			ownHandle: "ada",
			to: TO,
			wayOut: WAY_OUT,
		});
		expect(result.status).toBe("sent");
		expect(bodies[0]?.to).toBe(TO);
		expect(bodies[0]?.subject).toBe("Grace Lin followed you on Update Night");
		expect(bodies[0]?.headers).toEqual(WAY_OUT.headers);
		expect(String(bodies[0]?.html)).toContain(PAGE);
		expect(String(bodies[0]?.text)).toContain("/people/grace");
		// The mark is a link with an unnamed picture, so the link has the name.
		expect(String(bodies[0]?.html)).toContain('aria-label="Update Night"');
	});

	it("a job mail says why it fits and carries both ways out", async () => {
		const bodies = recordSends();
		const result = await sendJobAlert({
			companyName: "Acme",
			reasons: ["Your skills include Go"],
			slug: "platform-engineer-a1b2c3",
			title: "Platform engineer",
			to: TO,
			wayOut: WAY_OUT,
		});
		expect(result.status).toBe("sent");
		expect(bodies[0]?.subject).toBe("New job that fits you: Platform engineer");
		expect(bodies[0]?.headers).toEqual(WAY_OUT.headers);
		expect(String(bodies[0]?.html)).toContain(PAGE);
		expect(String(bodies[0]?.text)).toContain("Your skills include Go");
		expect(String(bodies[0]?.text)).toContain("/jobs/platform-engineer-a1b2c3");
	});

	it("a reply mail quotes the reply and carries both ways out", async () => {
		const bodies = recordSends();
		const result = await sendReplyAlert({
			postId: "6757c0ffee0000000000abcd",
			replierName: "Grace Lin",
			replyText: "Nice work",
			to: TO,
			wayOut: WAY_OUT,
		});
		expect(result.status).toBe("sent");
		expect(bodies[0]?.headers).toEqual(WAY_OUT.headers);
		expect(String(bodies[0]?.html)).toContain(PAGE);
		expect(String(bodies[0]?.text)).toContain("Nice work");
		expect(String(bodies[0]?.text)).toContain(
			"/posts/6757c0ffee0000000000abcd"
		);
	});
});
