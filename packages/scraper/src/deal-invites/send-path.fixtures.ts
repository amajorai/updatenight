/**
 * Set-up of the send path tests: an open gate, a store, and a useSend
 * provider with a fake transport that records what it was asked to post.
 * Nothing here reaches a network.
 */
import { DEFAULT_DEAL_INVITE_CONFIG, type DealInviteConfig } from "./config.ts";
import type {
	EmailProviders,
	FileWriter,
	OutboundMessage,
} from "./provider.ts";
import { runDealInvites } from "./run.ts";
import { readSendGate, type SendGate } from "./send-gate.ts";
import { TEMPLATE_VERSION } from "./template.ts";
import {
	campaign12,
	type contact,
	fakeLinks,
	MemoryStore,
} from "./test-fixtures.ts";
import {
	ColdProvider,
	type HttpPost,
	type HttpPostInit,
	UseSendProvider,
} from "./usesend-provider.ts";

export const NOW = new Date("2026-11-29T08:30:00.000Z");
export const API_KEY = "us_test_key_never_real_0123456789";

export const OPEN_ENV = {
	DEALS_EMAIL_ENABLED: "true",
	DEALS_EMAIL_TEMPLATE_APPROVED: TEMPLATE_VERSION,
};
export const OPEN_GATE = readSendGate(OPEN_ENV);

export const COLD_ON: DealInviteConfig = {
	...DEFAULT_DEAL_INVITE_CONFIG,
	coldPathEnabled: true,
};

export class MemoryFiles implements FileWriter {
	files = new Map<string, string>();

	mkdir() {
		return Promise.resolve();
	}

	writeFile(path: string, content: string) {
		this.files.set(path, content);
		return Promise.resolve();
	}
}

interface PostedRequest {
	body: {
		from: string;
		headers: Record<string, string>;
		html: string;
		subject: string;
		text: string;
		to: string[];
	};
	headers: Record<string, string>;
	url: string;
}

/** A transport that records every request and answers like useSend. */
export function fakeTransport(answer?: {
	ok: boolean;
	status: number;
	json?: unknown;
}) {
	const requests: PostedRequest[] = [];
	const post: HttpPost = (url: string, init: HttpPostInit) => {
		requests.push({
			url,
			headers: init.headers,
			body: JSON.parse(init.body),
		});
		return Promise.resolve({
			ok: answer?.ok ?? true,
			status: answer?.status ?? 200,
			json: () =>
				Promise.resolve(
					answer?.json ?? { emailId: `us_msg_${requests.length}` }
				),
		});
	};
	return { requests, post };
}

export function optInOutbound(
	extra: Partial<OutboundMessage> = {}
): OutboundMessage {
	return {
		outboundEmailId: "row1",
		campaignSlug: "12-12-2026",
		kind: "invite",
		to: "owner@acme.io",
		from: DEFAULT_DEAL_INVITE_CONFIG.fromByRoute.optin,
		route: "optin",
		consent: { at: "2026-11-01T00:00:00.000Z", source: "deal_submitted" },
		subject: "<ADV> List your 12.12 deal on Update Night (Singapore)",
		headers: {
			"List-Unsubscribe":
				"<https://api.updatenight.com/api/deals/unsubscribe?token=t>",
			"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
		},
		text: "text",
		html: "<p>html</p>",
		templateVersion: TEMPLATE_VERSION,
		...extra,
	};
}

export function liveProviders(
	gate: () => SendGate = () => OPEN_GATE,
	answer?: Parameters<typeof fakeTransport>[0]
) {
	const transport = fakeTransport(answer);
	const files = new MemoryFiles();
	const providers: EmailProviders = {
		optin: new UseSendProvider({
			apiKey: API_KEY,
			gate,
			post: transport.post,
		}),
		cold: new ColdProvider("/out", files),
	};
	return { ...transport, files, providers };
}

export function storeWith(...contacts: ReturnType<typeof contact>[]) {
	const store = new MemoryStore(NOW);
	store.campaigns.push(campaign12());
	store.contacts.push(...contacts);
	return store;
}

export function run(
	store: MemoryStore,
	providers: EmailProviders,
	extra: Partial<Parameters<typeof runDealInvites>[0]> = {}
) {
	return runDealInvites({
		campaignSlug: "12-12-2026",
		kind: "invite",
		now: NOW,
		links: fakeLinks,
		providers,
		store,
		gate: OPEN_GATE,
		...extra,
	});
}
