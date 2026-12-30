import { describe, expect, it, mock } from "bun:test";
import type { TelegramAlertsConfig, WebPushConfig } from "./config.ts";
import { type DeliverDeps, deliverAlert } from "./deliver.ts";
import { buildAlert } from "./messages.ts";
import type { AlertSettingsView } from "./store.ts";

const TELEGRAM: TelegramAlertsConfig = {
	bot: "UpdateNightBot",
	publicApiUrl: "https://api.updatenight.com",
	setWebhook: false,
	siteUrl: "https://updatenight.com",
	token: "T",
	webhookSecret: "s".repeat(32),
};
const PUSH: WebPushConfig = {
	privateKey: "private",
	publicKey: "public",
	siteUrl: "https://updatenight.com",
	subject: "mailto:hello@updatenight.com",
};
const SUBSCRIPTION = {
	auth: "a".repeat(22),
	endpoint: "https://fcm.googleapis.com/fcm/send/1",
	p256dh: "b".repeat(87),
};
const REPLY = buildAlert({
	actorName: "Ada",
	postId: "p1",
	text: "Hi",
	type: "reply",
});

function setup(
	settings: Partial<AlertSettingsView> = {},
	overrides: Partial<DeliverDeps> = {}
) {
	const deps: DeliverDeps = {
		deletePushEndpoint: mock(async () => undefined),
		isBanned: mock(async () => false),
		push: () => PUSH,
		pushSubscriptionsOf: mock(async () => [SUBSCRIPTION]),
		readSettings: mock(async () => ({
			linkedName: "@ada",
			pushTypes: undefined,
			telegramChatId: "42",
			telegramTypes: undefined,
			...settings,
		})),
		sendPush: mock(async () => "ok" as const),
		sendTelegram: mock(async () => "ok" as const),
		telegram: () => TELEGRAM,
		unlinkChat: mock(async () => true),
		...overrides,
	};
	return deps;
}

describe("deliverAlert", () => {
	it("sends to the linked chat and every browser", async () => {
		const deps = setup();
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 1,
			telegram: true,
		});
		expect(deps.sendTelegram).toHaveBeenCalledWith({
			chatId: "42",
			html: expect.stringContaining("Ada replied to you"),
			token: "T",
		});
		expect(deps.sendPush).toHaveBeenCalledWith(
			SUBSCRIPTION,
			{
				body: "Hi",
				tag: "reply-p1",
				title: "Ada replied to you",
				url: "/posts/p1",
			},
			PUSH
		);
	});

	it("does no work while both channels are off", async () => {
		const deps = setup({}, { push: () => null, telegram: () => null });
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 0,
			telegram: false,
		});
		expect(deps.readSettings).not.toHaveBeenCalled();
	});

	it("sends a banned member nothing on any channel", async () => {
		const send = mock(async () => 1);
		const deps = setup(
			{},
			{ isBanned: mock(async () => true), phone: { on: () => true, send } }
		);
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 0,
			telegram: false,
		});
		expect(deps.isBanned).toHaveBeenCalledWith("u1");
		expect(deps.sendTelegram).not.toHaveBeenCalled();
		expect(deps.sendPush).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it("keeps to the kinds each channel wants", async () => {
		const deps = setup({ pushTypes: ["reply"], telegramTypes: ["follow"] });
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 1,
			telegram: false,
		});
		expect(deps.sendTelegram).not.toHaveBeenCalled();
	});

	it("sends nothing to Telegram without a linked chat", async () => {
		const deps = setup({ telegramChatId: null }, { push: () => null });
		await deliverAlert("u1", REPLY, deps);
		expect(deps.sendTelegram).not.toHaveBeenCalled();
		expect(deps.pushSubscriptionsOf).not.toHaveBeenCalled();
	});

	it("drops a blocked chat and a gone browser", async () => {
		const deps = setup(
			{},
			{
				sendPush: mock(async () => "gone" as const),
				sendTelegram: mock(async () => "blocked" as const),
			}
		);
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 0,
			telegram: false,
		});
		expect(deps.unlinkChat).toHaveBeenCalledWith("42");
		expect(deps.deletePushEndpoint).toHaveBeenCalledWith(SUBSCRIPTION.endpoint);
	});

	it("never throws", async () => {
		const deps = setup(
			{},
			{
				readSettings: mock(() => Promise.reject(new Error("db down"))),
			}
		);
		expect(await deliverAlert("u1", REPLY, deps)).toEqual({
			push: 0,
			telegram: false,
		});
	});
});
