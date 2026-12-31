/**
 * The two providers of the send path.
 *
 * UseSendProvider delivers, and only to merchants that opted in. It is the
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
	NoAnswerError,
	type OutboundMessage,
} from "./provider.ts";
import {
	assertCompliantMessage,
	isConsentSource,
	SendRefusedError,
} from "./route.ts";
import { gateAllows, type SendGate } from "./send-gate.ts";

/**
 * The env name of the useSend key of outreach mail. It is its own key, not
 * the key of account mail, scoped to the outreach domain.
 */
export const USESEND_KEY_ENV = "OUTREACH_USESEND_API_KEY";
/** The env name of the useSend address of outreach mail. */
export const USESEND_URL_ENV = "OUTREACH_USESEND_URL";
/**
 * The env name of the From line of outreach mail (on hello.updatenight.com).
 * When set it replaces the route's default From.
 */
export const USESEND_FROM_ENV = "OUTREACH_EMAIL_FROM";
/** The self-hosted useSend instance, used when OUTREACH_USESEND_URL is not set. */
export const DEFAULT_USESEND_URL = "https://send.amajor.ai";
/** The send endpoint, under the useSend address. */
export const USESEND_EMAILS_PATH = "/api/v1/emails";

const TRAILING_SLASHES = /\/+$/;

/** The full send URL for a useSend address (blank means the default). */
export function sendEmailsUrl(url?: string): string {
	const base = (url?.trim() || DEFAULT_USESEND_URL).replace(
		TRAILING_SLASHES,
		""
	);
	return `${base}${USESEND_EMAILS_PATH}`;
}

const SEND_TIMEOUT_MS = 15_000;
/** How often one email is asked for, always with the same idempotency key. */
const SEND_ATTEMPTS = 3;
/** A proxy that lost the answer of useSend; the email may have gone. */
const LOST_ANSWER_STATUSES = new Set([502, 504]);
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

export interface UseSendProviderOptions {
	apiKey: string;
	/** Read again before every send, so closing a switch stops a run. */
	gate: () => SendGate;
	post?: HttpPost;
	/** The useSend address (OUTREACH_USESEND_URL); blank means the default. */
	url?: string;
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

export class UseSendProvider implements EmailProvider {
	readonly dryRun = false;
	readonly name = "usesend";
	readonly route = "optin" as const;
	private readonly apiKey: string;
	private readonly endpoint: string;
	private readonly gate: () => SendGate;
	private readonly post: HttpPost;

	constructor(options: UseSendProviderOptions) {
		const apiKey = options.apiKey.trim();
		if (!apiKey) {
			throw new Error(`${USESEND_KEY_ENV} is not set`);
		}
		this.apiKey = apiKey;
		this.endpoint = sendEmailsUrl(options.url);
		this.gate = options.gate;
		this.post = options.post ?? networkPost;
	}

	/** Throws unless every rule holds. Makes no request. */
	private assertMaySend(message: OutboundMessage): void {
		if (!gateAllows(this.gate(), message.templateVersion)) {
			throw new SendRefusedError(
				"The send gate is closed: nothing goes to useSend"
			);
		}
		if (message.route !== "optin") {
			throw new SendRefusedError("useSend only takes the optin route");
		}
		if (!hasStoredConsent(message)) {
			throw new SendRefusedError(
				"No consent: a scraped contact never goes through useSend"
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

	/**
	 * Sends the email and answers its id. Without an answer it asks again
	 * with the same key, so useSend never makes a second email of it, and
	 * throws NoAnswerError when no answer comes at all.
	 */
	async send(message: OutboundMessage): Promise<string> {
		for (let attempt = 1; ; attempt += 1) {
			this.assertMaySend(message);
			try {
				return await this.request(message);
			} catch (error) {
				if (!(error instanceof NoAnswerError)) {
					// A refusal after a lost answer says nothing about the first try.
					throw attempt === 1 ? error : new NoAnswerError(String(error));
				}
				if (attempt === SEND_ATTEMPTS) {
					throw error;
				}
			}
		}
	}

	private async request(message: OutboundMessage): Promise<string> {
		let response: HttpPostResponse;
		try {
			response = await this.post(this.endpoint, {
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
			throw new NoAnswerError("useSend could not be reached");
		}
		if (LOST_ANSWER_STATUSES.has(response.status)) {
			throw new NoAnswerError(`useSend answered ${response.status}`);
		}
		if (!response.ok) {
			throw new Error(`useSend answered ${response.status}`);
		}
		// useSend answers { emailId }.
		const data = (await response.json().catch(() => null)) as {
			emailId?: unknown;
		} | null;
		const id = data?.emailId;
		if (typeof id !== "string" || !id || id.length > MAX_PROVIDER_ID_LENGTH) {
			throw new NoAnswerError("useSend gave no message id");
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
	/** The useSend address (OUTREACH_USESEND_URL); blank means the default. */
	url?: string;
}

/**
 * The providers of a run that may send: useSend for opted-in contacts, the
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
		throw new Error(`${USESEND_KEY_ENV} is not set`);
	}
	return {
		optin: new UseSendProvider({
			apiKey: options.apiKey,
			gate: options.gate,
			post: options.post,
			url: options.url,
		}),
		cold: new ColdProvider(options.dir, options.files),
	};
}
