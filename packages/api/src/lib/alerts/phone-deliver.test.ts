import { describe, expect, it, mock } from "bun:test";
import { type DeliverDeps, deliverAlert } from "./deliver.ts";
import { buildAlert } from "./messages.ts";
import type { PhoneSendResult, PhoneSendStatus } from "./phone.ts";
import {
	checkPhoneReceipts,
	type PhoneDeps,
	toPhones,
} from "./phone-deliver.ts";

const CONFIG = { accessToken: null };
const NOW = new Date("2026-12-30T12:00:00Z");
const MINUTE = 60_000;
const NOTHING = { failed: false, sent: 0 };
const REPLY = buildAlert({
	actorName: "Ada",
	postId: "p1",
	text: "Hi",
	type: "reply",
});

function result(
	token: string,
	status: PhoneSendStatus,
	ticketId: string | null = null
): PhoneSendResult {
	return { status, ticketId, token };
}

function setup(overrides: Partial<PhoneDeps> = {}): PhoneDeps {
	return {
		clearTickets: mock(async () => undefined),
		config: () => CONFIG,
		deletePhone: mock(async () => undefined),
		deletePhonesByTicket: mock(async () => undefined),
		keepTicket: mock(async () => undefined),
		now: () => NOW,
		receipts: mock(async () => new Map<string, PhoneSendStatus>()),
		send: mock(async () => [result("A", "ok", "t1")]),
		ticketsBefore: mock(async () => []),
		tokensOf: mock(async () => ["A"]),
		typesOf: mock(async () => undefined),
		...overrides,
	};
}

describe("toPhones", () => {
	it("sends to every phone, keeps the ticket and drops a dead one", async () => {
		const deps = setup({
			send: mock(async () => [
				result("A", "ok", "t1"),
				result("B", "gone"),
				result("C", "failed"),
			]),
			tokensOf: mock(async () => ["A", "B", "C"]),
		});
		expect(await toPhones("u1", REPLY, deps)).toEqual({
			failed: true,
			sent: 1,
		});
		expect(deps.send).toHaveBeenCalledWith(["A", "B", "C"], REPLY, CONFIG);
		expect(deps.keepTicket).toHaveBeenCalledTimes(1);
		expect(deps.keepTicket).toHaveBeenCalledWith({
			at: NOW,
			id: "t1",
			token: "A",
		});
		expect(deps.deletePhone).toHaveBeenCalledTimes(1);
		expect(deps.deletePhone).toHaveBeenCalledWith("B");
	});

	it("does no work while the switch is off", async () => {
		const deps = setup({ config: () => null });
		expect(await toPhones("u1", REPLY, deps)).toEqual(NOTHING);
		expect(deps.tokensOf).not.toHaveBeenCalled();
	});

	it("keeps to the kinds the member wants", async () => {
		const deps = setup({ typesOf: mock(async () => ["follow"]) });
		expect(await toPhones("u1", REPLY, deps)).toEqual(NOTHING);
		expect(deps.send).not.toHaveBeenCalled();
	});

	it("never throws, and says that it failed", async () => {
		const deps = setup({
			tokensOf: mock(() => Promise.reject(new Error("db down"))),
		});
		expect(await toPhones("u1", REPLY, deps)).toEqual({
			failed: true,
			sent: 0,
		});
	});

	it("counts a phone that took the alert when its ticket is not kept", async () => {
		const deps = setup({
			keepTicket: mock(() => Promise.reject(new Error("db down"))),
		});
		expect(await toPhones("u1", REPLY, deps)).toEqual({
			failed: false,
			sent: 1,
		});
	});
});

describe("deliverAlert with phones", () => {
	const others = (phone: DeliverDeps["phone"]): DeliverDeps => ({
		deletePushEndpoint: mock(async () => undefined),
		isBanned: mock(async () => false),
		phone,
		push: () => null,
		pushSubscriptionsOf: mock(async () => []),
		readSettings: mock(async () => ({
			linkedName: null,
			pushTypes: undefined,
			telegramChatId: null,
			telegramTypes: undefined,
		})),
		sendPush: mock(async () => "ok" as const),
		sendTelegram: mock(async () => "ok" as const),
		telegram: () => null,
		unlinkChat: mock(async () => true),
	});

	it("reaches phones when they are the only channel", async () => {
		const send = mock(async () => ({ failed: false, sent: 2 }));
		expect(
			await deliverAlert("u1", REPLY, others({ on: () => true, send }))
		).toEqual({ phone: 2, push: 0, telegram: false });
		expect(send).toHaveBeenCalledWith("u1", REPLY);
	});

	it("asks no phone while they are off", async () => {
		const send = mock(async () => ({ failed: false, sent: 2 }));
		expect(
			await deliverAlert("u1", REPLY, others({ on: () => false, send }))
		).toEqual({ push: 0, telegram: false });
		expect(send).not.toHaveBeenCalled();
	});
});

describe("checkPhoneReceipts", () => {
	const ticket = (id: string, minutes: number) => ({
		at: new Date(NOW.getTime() - minutes * MINUTE),
		id,
		token: `token-${id}`,
	});

	it("drops dead phones, clears read tickets and waits for the rest", async () => {
		const deps = setup({
			receipts: mock(
				async () =>
					new Map<string, PhoneSendStatus>([
						["ok", "ok"],
						["dead", "gone"],
						["refused", "failed"],
					])
			),
			ticketsBefore: mock(async () => [
				ticket("old", 25 * 60),
				ticket("ok", 20),
				ticket("dead", 20),
				ticket("refused", 20),
				ticket("waiting", 20),
			]),
		});
		await checkPhoneReceipts(deps);
		expect(deps.ticketsBefore).toHaveBeenCalledWith(
			new Date(NOW.getTime() - 15 * MINUTE)
		);
		expect(deps.deletePhonesByTicket).toHaveBeenCalledWith(["dead"]);
		expect(deps.clearTickets).toHaveBeenCalledWith(["old", "ok", "refused"]);
	});

	it("tries again later when the call failed", async () => {
		const deps = setup({
			receipts: mock(async () => null),
			ticketsBefore: mock(async () => [ticket("ok", 20)]),
		});
		await checkPhoneReceipts(deps);
		expect(deps.deletePhonesByTicket).not.toHaveBeenCalled();
		expect(deps.clearTickets).not.toHaveBeenCalled();
	});

	it("does nothing while off, and never throws", async () => {
		const off = setup({ config: () => null });
		await checkPhoneReceipts(off);
		expect(off.ticketsBefore).not.toHaveBeenCalled();
		const down = setup({
			ticketsBefore: mock(() => Promise.reject(new Error("db down"))),
		});
		expect(await checkPhoneReceipts(down)).toBeUndefined();
	});
});
