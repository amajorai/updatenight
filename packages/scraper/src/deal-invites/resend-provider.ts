/**
 * The two providers of the send path.
 *
 * ResendProvider delivers, and only to merchants that opted in. It is the
 * last line before an email leaves, so it checks everything again on its
 * own: the send gate (both switches), the route, the stored opt-in that
 * sendRouted put on the message, and the <ADV> subject with the one-click
 * unsubscribe headers. A message that fails any of them is refused before
 * a request is made. It is built only by sendProviders, behind the gate.
 *
 * ColdProvider is the route for first invites to scraped addresses. Its
 * provider is not chosen, so it has no implementation that delivers: it
 * only writes dry-run files, whatever the switches say.
 *
 * No test and no run of this build reaches a provider: the tests pass a
 * fake transport, and the gate is closed everywhere.
 */
import {
	DryRunProvider,
	type EmailProvider,
	type EmailProviders,
	type FileWriter,
	type OutboundMessage,
} from "./provider.ts";
import {
	assertCompliantMessage,
	isConsentSource,
	SendRefusedError,
} from "./route.ts";
import { gateAllows, type SendGate } from "./send-gate.ts";

/** The env name of the Resend key for deals mail (sending access only). */
export const DEALS_RESEND_KEY_ENV = "DEALS_RESEND_API_KEY";

export const RESEND_EMAILS_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 15_000;
const MAX_PROVIDER_ID_LENGTH = 200;
const ADDRESS_RE = /^[^\s@<>"',;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export interface HttpPostInit {
	body: string;
	headers: Record<string, string>;
	method: "POST";
	signal?: AbortSignal;
}

export interface HttpPostResponse {
	json(): Promise<unknown>;
	ok: boolean;
	status: number;
}

/** The one network call of the provider; the tests pass a fake. */
export type HttpPost = (
	url: string,
	init: HttpPostInit
) => Promise<HttpPostResponse>;

const networkPost: HttpPost = (url, init) => fetch(url, init);

export interface ResendProviderOptions {
	apiKey: string;
	/** Read again before every send, so closing a switch stops a run. */
	gate: () => SendGate;
	post?: HttpPost;
}

function hasStoredConsent(message: OutboundMessage): boolean {
	const consent = message.consent;
	return (
		Boolean(consent) &&
		isConsentSource(consent?.source) &&
		typeof consent?.at === "string" &&
		!Number.isNaN(Date.parse(consent.at))
	);
}

export class ResendProvider implements EmailProvider {
	readonly dryRun = false;
	readonly name = "resend";
	readonly route = "resend" as const;
	private readonly apiKey: string;
	private readonly gate: () => SendGate;
	private readonly post: HttpPost;

	constructor(options: ResendProviderOptions) {
		const apiKey = options.apiKey.trim();
		if (!apiKey) {
			throw new Error(`${DEALS_RESEND_KEY_ENV} is not set`);
		}
		this.apiKey = apiKey;
		this.gate = options.gate;
		this.post = options.post ?? networkPost;
	}

	/** Throws unless every rule holds. Makes no request. */
	private assertMaySend(message: OutboundMessage): void {
		if (!gateAllows(this.gate(), message.templateVersion)) {
			throw new SendRefusedError(
				"The send gate is closed: nothing goes to Resend"
			);
		}
		if (message.route !== "resend") {
			throw new SendRefusedError("Resend only takes the resend route");
		}
		if (!hasStoredConsent(message)) {
			throw new SendRefusedError(
				"No consent: a scraped contact never goes through Resend"
			);
		}
		assertCompliantMessage(message);
		if (!ADDRESS_RE.test(message.to)) {
			throw new SendRefusedError("The recipient is not one plain address");
		}
		if (!message.from.trim()) {
			throw new SendRefusedError("The message has no sender");
		}
	}

	async send(message: OutboundMessage): Promise<string> {
		this.assertMaySend(message);
		let response: HttpPostResponse;
		try {
			response = await this.post(RESEND_EMAILS_URL, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.apiKey}`,
					"Content-Type": "application/json",
					// One row is one email: a repeated request for the same row
					// is not delivered twice.
					"Idempotency-Key": `deal-${message.kind}-${message.outboundEmailId}`,
				},
				body: JSON.stringify({
					from: message.from,
					to: [message.to],
					subject: message.subject,
					text: message.text,
					html: message.html,
					headers: message.headers,
				}),
				signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
			});
		} catch {
			// The cause may hold the request, and the request holds the key.
			throw new Error("Resend could not be reached");
		}
		if (!response.ok) {
			throw new Error(`Resend answered ${response.status}`);
		}
		const data = (await response.json().catch(() => null)) as {
			id?: unknown;
		} | null;
		const id = data?.id;
		if (typeof id !== "string" || !id || id.length > MAX_PROVIDER_ID_LENGTH) {
			throw new Error("Resend gave no message id");
		}
		return id;
	}
}

/**
 * The cold route: first invites to scraped addresses. Dry run only. There
 * is no provider behind it, so it can never deliver.
 */
export class ColdProvider extends DryRunProvider {
	constructor(dir: string, files?: FileWriter) {
		super(dir, "cold", files);
	}
}

export interface SendProviderOptions {
	apiKey: string | undefined;
	/** Where the cold route writes its dry-run files. */
	dir: string;
	files?: FileWriter;
	gate: () => SendGate;
	post?: HttpPost;
}

/**
 * The providers of a run that may send: Resend for opted-in contacts, the
 * cold dry run for the rest. Throws while the gate is closed or the key is
 * missing, so a provider that delivers only exists behind both switches.
 */
export function sendProviders(options: SendProviderOptions): EmailProviders {
	const gate = options.gate();
	if (!(gate.open && gate.closedBy.length === 0)) {
		throw new Error(
			`The send gate is closed: ${gate.closedBy.join("; ") || "unknown"}`
		);
	}
	if (!options.apiKey?.trim()) {
		throw new Error(`${DEALS_RESEND_KEY_ENV} is not set`);
	}
	return {
		resend: new ResendProvider({
			apiKey: options.apiKey,
			gate: options.gate,
			post: options.post,
		}),
		cold: new ColdProvider(options.dir, options.files),
	};
}
