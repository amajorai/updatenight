import { describe, expect, it, mock } from "bun:test";
import { buildAlert } from "./messages.ts";
import {
	escapeHtml,
	hashLinkCode,
	LINK_CODE_TTL_MS,
	newLinkCode,
	readTelegramUpdate,
	replyTelegramMessage,
	sendTelegramMessage,
	setTelegramWebhook,
	telegramAlertText,
	telegramStartLink,
	webhookSecretMatches,
} from "./telegram.ts";

const START_CODE = /^[A-Za-z0-9_-]{24}$/;
const HEX_64 = /^[a-f0-9]{64}$/;

function privateMessage(text: string, chat: Record<string, unknown> = {}) {
	return {
		message: {
			chat: { first_name: "Ada", id: 42, type: "private", ...chat },
			text,
		},
		update_id: 1,
	};
}

describe("link codes", () => {
	it("makes a fresh code that only its hash identifies", () => {
		const now = new Date("2026-12-14T00:00:00Z");
		const one = newLinkCode(now);
		const two = newLinkCode(now);
		expect(one.code).toMatch(START_CODE);
		expect(one.code).not.toBe(two.code);
		expect(one.hash).toBe(hashLinkCode(one.code));
		expect(one.hash).toMatch(HEX_64);
		expect(one.hash).not.toContain(one.code);
		expect(one.expiresAt.getTime() - now.getTime()).toBe(LINK_CODE_TTL_MS);
	});

	it("builds the deep link to the bot", () => {
		expect(telegramStartLink("UpdateNightBot", "abc_DEF-123")).toBe(
			"https://t.me/UpdateNightBot?start=abc_DEF-123"
		);
	});
});

describe("webhookSecretMatches", () => {
	const secret = "a".repeat(32);
	it("takes only the exact secret", () => {
		expect(webhookSecretMatches(secret, secret)).toBe(true);
		expect(webhookSecretMatches(undefined, secret)).toBe(false);
		expect(webhookSecretMatches("", secret)).toBe(false);
		expect(webhookSecretMatches("a".repeat(31), secret)).toBe(false);
		expect(webhookSecretMatches(`${secret}a`, secret)).toBe(false);
	});
});

describe("readTelegramUpdate", () => {
	it("reads /start with a code and the chat name", () => {
		const code = newLinkCode().code;
		expect(
			readTelegramUpdate(privateMessage(`/start ${code}`, { username: "ada" }))
		).toEqual({ chatId: "42", code, kind: "start", name: "@ada" });
	});

	it("reads /start without a code, and a code that is not one", () => {
		expect(readTelegramUpdate(privateMessage("/start"))).toEqual({
			chatId: "42",
			code: null,
			kind: "start",
			name: "Ada",
		});
		expect(readTelegramUpdate(privateMessage("/start <b>x</b>"))).toMatchObject(
			{ code: null, kind: "start" }
		);
	});

	it("reads /stop, also addressed to the bot", () => {
		expect(readTelegramUpdate(privateMessage("/stop"))).toEqual({
			chatId: "42",
			kind: "stop",
		});
		expect(readTelegramUpdate(privateMessage("/stop@UpdateNightBot"))).toEqual({
			chatId: "42",
			kind: "stop",
		});
	});

	it("ignores groups, other text and other updates", () => {
		expect(
			readTelegramUpdate(privateMessage("/stop", { type: "group" }))
		).toBeNull();
		expect(readTelegramUpdate(privateMessage("hello"))).toBeNull();
		expect(readTelegramUpdate({ edited_message: {} })).toBeNull();
		expect(readTelegramUpdate(null)).toBeNull();
		expect(readTelegramUpdate("x")).toBeNull();
		expect(
			readTelegramUpdate(privateMessage("/stop", { id: "42" }))
		).toBeNull();
	});
});

describe("telegramAlertText", () => {
	it("escapes what members wrote", () => {
		expect(escapeHtml(`<a href="x">&</a>`)).toBe(
			"&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;"
		);
		const text = telegramAlertText(
			buildAlert({
				actorName: "<Eve>",
				postId: "p1",
				text: "1 < 2 & <script>",
				type: "reply",
			}),
			"https://updatenight.com"
		);
		expect(text).toBe(
			[
				"<b>&lt;Eve&gt; replied to you</b>",
				"1 &lt; 2 &amp; &lt;script&gt;",
				'<a href="https://updatenight.com/posts/p1">Open on Update Night</a>',
			].join("\n")
		);
	});
});

function answer(status: number, body: unknown = {}): Response {
	return new Response(JSON.stringify(body), { status });
}

describe("sendTelegramMessage", () => {
	const input = { chatId: "42", html: "<b>Hi</b>", token: "T0KEN" };

	it("posts the message in HTML mode", async () => {
		const fetcher = mock(async (_url: string, _init: RequestInit) =>
			answer(200, { ok: true })
		);
		expect(await sendTelegramMessage(input, fetcher)).toBe("ok");
		const [url, init] = fetcher.mock.calls[0] ?? [];
		expect(url).toBe("https://api.telegram.org/botT0KEN/sendMessage");
		expect(JSON.parse(String(init?.body))).toEqual({
			chat_id: "42",
			link_preview_options: { is_disabled: true },
			parse_mode: "HTML",
			text: "<b>Hi</b>",
		});
	});

	it("tells a blocked bot or a lost chat from a failure", async () => {
		expect(await sendTelegramMessage(input, async () => answer(403))).toBe(
			"blocked"
		);
		expect(
			await sendTelegramMessage(input, async () =>
				answer(400, { description: "Bad Request: chat not found" })
			)
		).toBe("blocked");
		expect(
			await sendTelegramMessage(input, async () =>
				answer(400, { description: "Bad Request: can't parse entities" })
			)
		).toBe("failed");
		expect(await sendTelegramMessage(input, async () => answer(500))).toBe(
			"failed"
		);
		expect(
			await sendTelegramMessage(input, () => Promise.reject(new Error("x")))
		).toBe("failed");
	});
});

describe("sendTelegramMessage when Telegram gets too many", () => {
	const input = { chatId: "42", html: "Hi", token: "T0KEN" };
	const tooMany = (seconds?: number) =>
		answer(
			429,
			seconds === undefined ? {} : { parameters: { retry_after: seconds } }
		);

	/** Sends against these answers in turn; the last one repeats. */
	async function sendAgainst(answers: (() => Response)[]) {
		const waits: number[] = [];
		let calls = 0;
		const result = await sendTelegramMessage(
			input,
			() => {
				const next = answers[Math.min(calls, answers.length - 1)];
				calls += 1;
				return next
					? Promise.resolve(next())
					: Promise.reject(new Error("no answer"));
			},
			(ms) => {
				waits.push(ms);
				return Promise.resolve();
			}
		);
		return { calls, result, waits };
	}

	it("waits as long as asked and sends again", async () => {
		expect(
			await sendAgainst([() => tooMany(3), () => tooMany(1), () => answer(200)])
		).toEqual({ calls: 3, result: "ok", waits: [3000, 1000] });
	});

	it("gives up after a few tries", async () => {
		expect(await sendAgainst([() => tooMany(1)])).toEqual({
			calls: 4,
			result: "failed",
			waits: [1000, 1000, 1000],
		});
	});

	it("does not wait for minutes, or when no time is given", async () => {
		for (const seconds of [61, undefined]) {
			expect(await sendAgainst([() => tooMany(seconds)])).toEqual({
				calls: 1,
				result: "failed",
				waits: [],
			});
		}
	});
});

describe("replyTelegramMessage", () => {
	it("asks once and never waits, also when Telegram gets too many", async () => {
		const fetcher = mock(async (_url: string, _init: RequestInit) =>
			answer(429, { parameters: { retry_after: 60 } })
		);
		const input = { chatId: "42", html: "Hi", token: "T0KEN" };
		expect(await replyTelegramMessage(input, fetcher)).toBe("failed");
		expect(fetcher).toHaveBeenCalledTimes(1);
	});
});

describe("setTelegramWebhook", () => {
	it("asks for messages only, with the secret", async () => {
		const fetcher = mock(async (_url: string, _init: RequestInit) =>
			answer(200)
		);
		const ok = await setTelegramWebhook(
			{
				secret: "s".repeat(20),
				token: "T",
				url: "https://api.example.com/api/alerts/telegram/webhook",
			},
			fetcher
		);
		expect(ok).toBe(true);
		const [url, init] = fetcher.mock.calls[0] ?? [];
		expect(url).toBe("https://api.telegram.org/botT/setWebhook");
		expect(JSON.parse(String(init?.body))).toEqual({
			allowed_updates: ["message"],
			secret_token: "s".repeat(20),
			url: "https://api.example.com/api/alerts/telegram/webhook",
		});
	});
});
