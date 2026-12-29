import { describe, expect, mock, test } from "bun:test";

// The same values as send.test.ts, so either mock of the env gives them.
const env = {
	EMAIL_FROM: "Update Night <no-reply@updatenight.com>",
	EMAIL_REPLY_TO: "hello@updatenight.com",
	USESEND_API_KEY: "us_test_key_never_real_0123456789",
	USESEND_URL: "https://send.test.local",
};
mock.module("@updatenight/env/server", () => ({ env }));

const { sendTeamNotice, TEAM_INBOX } = await import("./index.tsx");

interface Call {
	body: Record<string, unknown>;
	headers: Record<string, string>;
	url: string;
}

/** A stand-in for useSend: records each request and answers with `status`. */
function useSendAnswering(status: number) {
	const calls: Call[] = [];
	const fetch = mock((url: string, init: RequestInit) => {
		calls.push({
			body: JSON.parse(String(init.body)),
			headers: init.headers as Record<string, string>,
			url,
		});
		return Promise.resolve(
			Response.json(status === 200 ? { emailId: "em_team_1" } : {}, { status })
		);
	});
	return { calls, fetch };
}

const quiet = {
	log: () => undefined,
	sleep: () => Promise.resolve(),
};

const NOTICE = { subject: "New sponsor to review", text: "Details" };

describe("a notice to the team", () => {
	test("goes through useSend to the site's own inbox in the shared layout", async () => {
		const useSend = useSendAnswering(200);
		await sendTeamNotice(
			{ ...NOTICE, replyTo: "buyer@vector.example.test" },
			{ ...quiet, fetch: useSend.fetch }
		);

		expect(TEAM_INBOX).toBe("hello@updatenight.com");
		expect(useSend.fetch).toHaveBeenCalledTimes(1);
		const [call] = useSend.calls;
		expect(call?.url).toBe("https://send.test.local/api/v1/emails");
		expect(call?.headers.Authorization).toBe(
			"Bearer us_test_key_never_real_0123456789"
		);
		expect(call?.headers["Idempotency-Key"]).toStartWith("updatenight-v1:");
		const { html, ...rest } = call?.body ?? {};
		expect(String(html)).toContain("Details");
		expect(String(html)).toContain(
			"/brand-kit/icon/update-night-icon-black.png"
		);
		expect(rest).toEqual({
			from: "Update Night <no-reply@updatenight.com>",
			replyTo: "buyer@vector.example.test",
			subject: "New sponsor to review",
			text: "Details",
			to: "hello@updatenight.com",
		});
	});

	test("replies go to EMAIL_REPLY_TO when the sponsor gave no address", async () => {
		const useSend = useSendAnswering(200);
		await sendTeamNotice(NOTICE, { ...quiet, fetch: useSend.fetch });
		expect(useSend.calls[0]?.body.replyTo).toBe("hello@updatenight.com");
		expect(useSend.calls[0]?.body.to).toBe("hello@updatenight.com");
		expect(useSend.calls[0]?.url).not.toContain("resend");
	});

	test("fails loudly when useSend refuses it", async () => {
		const useSend = useSendAnswering(403);
		await expect(
			sendTeamNotice(NOTICE, { ...quiet, fetch: useSend.fetch })
		).rejects.toThrow("useSend refused the team-notice email (403)");
	});

	test("fails loudly without a key, and makes no request", async () => {
		const useSend = useSendAnswering(200);
		await expect(
			sendTeamNotice(NOTICE, {
				...quiet,
				config: { url: "https://send.test.local" },
				fetch: useSend.fetch,
			})
		).rejects.toThrow("The notice was not sent: no-api-key");
		expect(useSend.fetch).not.toHaveBeenCalled();
	});
});
