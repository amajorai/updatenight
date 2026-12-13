/**
 * The one rule every outreach send passes: the first send is approved on
 * this server (OUTREACH_SENDING_APPROVED) and the kill switch is off. The
 * send runner and approved replies check it, and the provider the server
 * builds checks it again right before each request, so a send path added
 * later cannot skip it.
 */
import type { OutreachRuntimeConfig } from "./config.ts";
import type { OutreachStore } from "./store.ts";
import type { OutreachState } from "./types.ts";
import {
	createUseSendProvider,
	type FetchLike,
	type MailProvider,
} from "./usesend.ts";

export const NOT_APPROVED_REASON = "the first send is not approved yet";
export const KILL_SWITCH_REASON = "kill switch is on";

/** Why no outreach email may go at all, or null when the switch allows it. */
export function killSwitchReason(
	config: Pick<OutreachRuntimeConfig, "sendingApproved">,
	state: Pick<OutreachState, "sendingEnabled">
): string | null {
	if (!config.sendingApproved) {
		return NOT_APPROVED_REASON;
	}
	if (!state.sendingEnabled) {
		return KILL_SWITCH_REASON;
	}
	return null;
}

export class KillSwitchError extends Error {
	constructor(reason: string) {
		super(`Outreach send refused: ${reason}`);
		this.name = "KillSwitchError";
	}
}

/**
 * The provider with the kill switch in front: each send reads the control
 * row first and refuses without a network call while sending is off.
 */
export function guardProvider(
	provider: MailProvider,
	input: {
		config: Pick<OutreachRuntimeConfig, "sendingApproved">;
		store: Pick<OutreachStore, "getState">;
	}
): MailProvider {
	return {
		latestStatus: (providerId) => provider.latestStatus(providerId),
		async send(email) {
			const reason = killSwitchReason(
				input.config,
				await input.store.getState()
			);
			if (reason) {
				throw new KillSwitchError(reason);
			}
			return await provider.send(email);
		},
	};
}

/**
 * The only mail provider outreach has: our useSend server with the kill
 * switch in front, or null while either useSend value is missing. There is
 * no other provider and no fallback, so outreach mail never goes through
 * Resend.
 */
export function outreachMailProvider(input: {
	config: Pick<OutreachRuntimeConfig, "sendingApproved" | "usesend">;
	fetchImpl?: FetchLike;
	store: Pick<OutreachStore, "getState">;
}): MailProvider | null {
	const { config, fetchImpl, store } = input;
	if (!config.usesend) {
		return null;
	}
	return guardProvider(
		createUseSendProvider({ ...config.usesend, fetchImpl }),
		{ config, store }
	);
}
