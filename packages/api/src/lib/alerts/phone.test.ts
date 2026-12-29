import { describe, expect, it, mock } from "bun:test";
import { alertsOn, phonePushConfig } from "./config.ts";
import { buildAlert } from "./messages.ts";
import {
	collapseIdOf,
	PHONE_CHANNEL_ID,
	type PhoneSendResult,
	phoneMessage,
	readPhoneDevice,
	readPhoneReceipts,
	readPhoneToken,
	sendPhonePush,
} from "./phone.ts";

const TOKEN = "ExponentPushToken[abcdefghijklmnopqrstuv]";
const OTHER = "ExponentPushToken[zyxwvutsrqponmlkjihgfe]";
const CONFIG = { accessToken: null };
const HEX_64 = /^[0-9a-f]{64}$/;
const REPLY = buildAlert({
	actorName: "Ada",
	postId: "p1",
	text: "Hi",
	type: "reply",
});

function answering(body: unknown, status = 200) {
	return mock(
		async (_url: string, _init: RequestInit) =>
			new Response(JSON.stringify(body), { status })
	);
}

function sentBy(fetcher: ReturnType<typeof answering>) {
	const [url, init] = fetcher.mock.calls[0] ?? [];
	return {
		body: JSON.parse(String(init?.body)) as unknown,
		headers: new Headers(init?.headers),
		url,
	};
}

describe("phonePushConfig", () => {
	it("is off unless the switch is exactly true", () => {
		expect(phonePushConfig({})).toBeNull();
		expect(phonePushConfig({ PHONE_PUSH_ENABLED: "1" })).toBeNull();
		expect(alertsOn({ PHONE_PUSH_ENABLED: "false" })).toBe(false);
	});

	it("needs no key, and passes one on", () => {
		expect(phonePushConfig({ PHONE_PUSH_ENABLED: "true" })).toEqual({
			accessToken: null,
		});
		expect(
			phonePushConfig({ EXPO_ACCESS_TOKEN: "K", PHONE_PUSH_ENABLED: "true" })
		).toEqual({ accessToken: "K" });
		expect(alertsOn({ PHONE_PUSH_ENABLED: "true" })).toBe(true);
	});
});

describe("reading a phone", () => {
	it("takes an Expo token and a known platform", () => {
		expect(readPhoneDevice({ platform: "ios", token: TOKEN })).toEqual({
			platform: "ios",
			token: TOKEN,
		});
		expect(readPhoneToken({ token: "ExpoPushToken[abcdefgh]" })).toBe(
			"ExpoPushToken[abcdefgh]"
		);
	});

	it("refuses anything else", () => {
		expect(readPhoneDevice(null)).toBeNull();
		expect(readPhoneDevice({ platform: "web", token: TOKEN })).toBeNull();
		expect(readPhoneDevice({ platform: "ios", token: "abc" })).toBeNull();
		expect(readPhoneToken({ token: { $ne: null } })).toBeNull();
		expect(readPhoneToken({ token: `${TOKEN} ` })).toBeNull();
	});
});

describe("phoneMessage", () => {
	it("gives one event one id on both systems, so it shows once", () => {
		const first = phoneMessage(TOKEN, REPLY);
		expect(first).toEqual(phoneMessage(TOKEN, REPLY));
		expect(first).toMatchObject({
			body: "Hi",
			channelId: PHONE_CHANNEL_ID,
			collapseId: "reply-p1",
			data: { url: "/posts/p1" },
			tag: "reply-p1",
			title: "Ada replied to you",
			to: TOKEN,
		});
	});

	it("hashes a tag that is too long for Apple", () => {
		const long = `digest-${"a".repeat(80)}`;
		expect(collapseIdOf(long)).toMatch(HEX_64);
		expect(collapseIdOf(long)).toBe(collapseIdOf(long));
		expect(collapseIdOf(`${long}b`)).not.toBe(collapseIdOf(long));
	});
});

describe("sendPhonePush", () => {
	it("sends every phone in one call and reads the tickets in order", async () => {
		const fetcher = answering({
			data: [
				{ id: "t1", status: "ok" },
				{ details: { error: "DeviceNotRegistered" }, status: "error" },
			],
		});
		expect(await sendPhonePush([TOKEN, OTHER], REPLY, CONFIG, fetcher)).toEqual(
			[
				{ status: "ok", ticketId: "t1", token: TOKEN },
				{ status: "gone", ticketId: null, token: OTHER },
			]
		);
		const sent = sentBy(fetcher);
		expect(sent.url).toBe("https://exp.host/--/api/v2/push/send");
		expect(sent.body).toEqual([
			phoneMessage(TOKEN, REPLY),
			phoneMessage(OTHER, REPLY),
		]);
		expect(sent.headers.has("Authorization")).toBe(false);
	});

	it("sends the access token when there is one", async () => {
		const fetcher = answering({ data: [{ id: "t1", status: "ok" }] });
		await sendPhonePush([TOKEN], REPLY, { accessToken: "K" }, fetcher);
		expect(sentBy(fetcher).headers.get("Authorization")).toBe("Bearer K");
	});

	it("fails without throwing, and keeps the phones", async () => {
		const failed: PhoneSendResult[] = [
			{ status: "failed", ticketId: null, token: TOKEN },
		];
		const refused = answering({ errors: [{ code: "X" }] }, 400);
		const down = mock(() => Promise.reject(new Error("no network")));
		const other = answering({
			data: [{ details: { error: "MessageRateExceeded" }, status: "error" }],
		});
		for (const fetcher of [refused, down, other]) {
			expect(await sendPhonePush([TOKEN], REPLY, CONFIG, fetcher)).toEqual(
				failed
			);
		}
	});

	it("makes no call without a phone", async () => {
		const fetcher = answering({ data: [] });
		expect(await sendPhonePush([], REPLY, CONFIG, fetcher)).toEqual([]);
		expect(fetcher).not.toHaveBeenCalled();
	});
});

describe("readPhoneReceipts", () => {
	it("leaves out what Expo does not know yet", async () => {
		const fetcher = answering({
			data: {
				t1: { status: "ok" },
				t2: { details: { error: "DeviceNotRegistered" }, status: "error" },
			},
		});
		const receipts = await readPhoneReceipts(
			["t1", "t2", "t3"],
			CONFIG,
			fetcher
		);
		expect([...(receipts ?? [])]).toEqual([
			["t1", "ok"],
			["t2", "gone"],
		]);
		expect(sentBy(fetcher).body).toEqual({ ids: ["t1", "t2", "t3"] });
	});

	it("is null when the call failed", async () => {
		expect(await readPhoneReceipts(["t1"], CONFIG, answering({}, 503))).toBe(
			null
		);
	});
});
