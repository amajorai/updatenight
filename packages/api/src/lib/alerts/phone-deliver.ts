import { type PhonePushConfig, phonePushConfig } from "./config.ts";
import type { AlertMessage } from "./messages.ts";
import {
	type PhoneSendResult,
	type PhoneSendStatus,
	readPhoneReceipts,
	sendPhonePush,
} from "./phone.ts";
import {
	clearPhoneTickets,
	deletePhone,
	deletePhonesByTicket,
	keepPhoneTicket,
	type PhoneTicket,
	phoneTicketsBefore,
	phoneTokensOf,
	readPhoneTypes,
} from "./phone-store.ts";
import { type StoredTypes, wantsType } from "./prefs.ts";

/** Expo asks to wait this long before a receipt is read. */
const RECEIPT_WAIT_MS = 15 * 60 * 1000;
/** Expo forgets a receipt after a day. */
const RECEIPT_KEPT_MS = 24 * 60 * 60 * 1000;

export interface PhoneDeps {
	clearTickets: (ids: readonly string[]) => Promise<void>;
	config: () => PhonePushConfig | null;
	deletePhone: (token: string) => Promise<void>;
	deletePhonesByTicket: (ids: readonly string[]) => Promise<void>;
	keepTicket: (ticket: PhoneTicket) => Promise<void>;
	now: () => Date;
	receipts: (
		ids: readonly string[],
		config: PhonePushConfig
	) => Promise<Map<string, PhoneSendStatus> | null>;
	send: (
		tokens: readonly string[],
		message: AlertMessage,
		config: PhonePushConfig
	) => Promise<PhoneSendResult[]>;
	ticketsBefore: (before: Date) => Promise<PhoneTicket[]>;
	tokensOf: (userId: string) => Promise<string[]>;
	typesOf: (userId: string) => Promise<StoredTypes>;
}

const defaultPhoneDeps: PhoneDeps = {
	clearTickets: clearPhoneTickets,
	config: () => phonePushConfig(),
	deletePhone,
	deletePhonesByTicket,
	keepTicket: keepPhoneTicket,
	now: () => new Date(),
	receipts: (ids, config) => readPhoneReceipts(ids, config),
	send: (tokens, message, config) => sendPhonePush(tokens, message, config),
	ticketsBefore: phoneTicketsBefore,
	tokensOf: phoneTokensOf,
	typesOf: readPhoneTypes,
};

function logFailure(what: string, error: unknown): void {
	const name = error instanceof Error ? error.name : "error";
	console.error(`[alerts] ${what} failed: ${name}`);
}

/** What several devices of one member answered. */
export interface SendCount {
	/** True when at least one of them could not be sent to. */
	failed: boolean;
	/** How many took the alert. */
	sent: number;
}

/** Drops the dead phones and keeps the tickets of the others. */
async function keepResults(
	results: readonly PhoneSendResult[],
	deps: PhoneDeps
): Promise<void> {
	try {
		await Promise.all(
			results.map(async ({ status, ticketId, token }) => {
				if (status === "gone") {
					await deps.deletePhone(token);
				} else if (status === "ok" && ticketId) {
					await deps.keepTicket({ at: deps.now(), id: ticketId, token });
				}
			})
		);
	} catch (error) {
		// The alert is out, so this must not count as a failed send.
		logFailure("phone clean-up", error);
	}
}

/**
 * Sends one alert to a member's phones that want this kind and answers how
 * many took it. Never throws, so the other channels keep their result.
 */
export async function toPhones(
	userId: string,
	message: AlertMessage,
	deps: PhoneDeps = defaultPhoneDeps
): Promise<SendCount> {
	const nothing = { failed: false, sent: 0 };
	const config = deps.config();
	if (!config) {
		return nothing;
	}
	try {
		const tokens = await deps.tokensOf(userId);
		if (tokens.length === 0) {
			return nothing;
		}
		if (!wantsType(await deps.typesOf(userId), message.type)) {
			return nothing;
		}
		const results = await deps.send(tokens, message, config);
		await keepResults(results, deps);
		return {
			failed: results.some((result) => result.status === "failed"),
			sent: results.filter((result) => result.status === "ok").length,
		};
	} catch (error) {
		logFailure("phone delivery", error);
		return { failed: true, sent: 0 };
	}
}

/** The phone part of deliverAlert (deliver.ts). */
export interface PhoneChannel {
	on: () => boolean;
	send: (userId: string, message: AlertMessage) => Promise<SendCount>;
}

export const phoneChannel: PhoneChannel = {
	on: () => phonePushConfig() !== null,
	send: (userId, message) => toPhones(userId, message),
};

/**
 * Reads the receipts of earlier sends and drops the phones whose token is
 * dead. Runs on the alert timer (server.ts); safe to run twice, and a failed
 * call is tried again on the next run. Never throws.
 */
export async function checkPhoneReceipts(
	deps: PhoneDeps = defaultPhoneDeps
): Promise<void> {
	const config = deps.config();
	if (!config) {
		return;
	}
	try {
		const now = deps.now().getTime();
		const tickets = await deps.ticketsBefore(new Date(now - RECEIPT_WAIT_MS));
		if (tickets.length === 0) {
			return;
		}
		const receipts = await deps.receipts(
			tickets.map((ticket) => ticket.id),
			config
		);
		const gone: string[] = [];
		const done: string[] = [];
		for (const ticket of tickets) {
			const status = receipts?.get(ticket.id);
			if (status === "gone") {
				gone.push(ticket.id);
			} else if (status || now - ticket.at.getTime() > RECEIPT_KEPT_MS) {
				done.push(ticket.id);
			}
		}
		if (gone.length > 0) {
			await deps.deletePhonesByTicket(gone);
		}
		if (done.length > 0) {
			await deps.clearTickets(done);
		}
	} catch (error) {
		logFailure("phone receipt check", error);
	}
}
