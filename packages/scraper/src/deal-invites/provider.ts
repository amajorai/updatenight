/**
 * The email provider seam. There are two routes behind it:
 * - "optin": only for contacts that opted in (consentAt and consentSource
 *   set). Mail to scraped addresses never goes through useSend.
 * - "cold": first invites to scraped addresses, through a separate provider
 *   on its own domain. That provider is not chosen yet; the path is off.
 *
 * This branch has no provider that sends. Both routes use the dry-run
 * provider, which writes each message to a JSON file, and runDealInvites
 * refuses any provider whose dryRun is not true. The real providers, the
 * send switches and the webhooks come with the send path (deals-owner),
 * and every send goes through sendRouted (route.ts), which keeps a contact
 * without consent away from useSend.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
	MerchantConsentSource,
	OutboundEmailKind,
} from "@updatenight/types/deals";

export const PROVIDER_ROUTES = ["optin", "cold"] as const;
export type ProviderRoute = (typeof PROVIDER_ROUTES)[number];

/** The stored opt-in of a contact, as a provider gets it. */
export interface MessageConsent {
	/** consentAt as an ISO timestamp. */
	at: string;
	source: MerchantConsentSource;
}

export interface OutboundMessage {
	campaignSlug: string;
	/**
	 * The contact's opt-in. Set by sendRouted for the useSend route, from the
	 * stored contact and never from the caller; the useSend provider refuses
	 * a message without it.
	 */
	consent?: MessageConsent;
	from: string;
	/** List-Unsubscribe and List-Unsubscribe-Post (one-click, RFC 8058). */
	headers: Record<string, string>;
	html: string;
	kind: OutboundEmailKind;
	/** The OutboundEmail row of this message. */
	outboundEmailId: string;
	/** The route sendRouted picked; set by it, never by the caller. */
	route: ProviderRoute;
	subject: string;
	templateVersion: string;
	text: string;
	to: string;
}

/**
 * The provider may have taken the email, but its answer never came. The email
 * must count as sent: mailing the contact again could be a second copy.
 */
export class NoAnswerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "NoAnswerError";
	}
}

export interface EmailProvider {
	/** True for a provider that never delivers anything. */
	readonly dryRun: boolean;
	/** Stored on the OutboundEmail row. */
	readonly name: string;
	/** The one route this provider serves; sendRouted checks it. */
	readonly route: ProviderRoute;
	/** Hands the message over and returns the provider's message id. */
	send(message: OutboundMessage): Promise<string>;
}

/** One provider per route. */
export interface EmailProviders {
	cold: EmailProvider;
	optin: EmailProvider;
}

export interface FileWriter {
	mkdir(dir: string): Promise<void>;
	writeFile(path: string, content: string): Promise<void>;
}

const nodeFiles: FileWriter = {
	async mkdir(dir) {
		await mkdir(dir, { recursive: true });
	},
	async writeFile(path, content) {
		await writeFile(path, content, "utf8");
	},
};

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

/** Writes every message to <dir>/<route>-<outboundEmailId>.json. Sends nothing. */
export class DryRunProvider implements EmailProvider {
	readonly dryRun = true;
	readonly name: string;
	readonly route: ProviderRoute;
	readonly dir: string;
	private readonly files: FileWriter;
	private madeDir = false;

	constructor(
		dir: string,
		route: ProviderRoute,
		files: FileWriter = nodeFiles
	) {
		this.dir = dir;
		this.route = route;
		this.name = `dry-run-${route}`;
		this.files = files;
	}

	async send(message: OutboundMessage): Promise<string> {
		if (!SAFE_ID_RE.test(message.outboundEmailId)) {
			throw new Error(
				`Unsafe outbound email id for a file name: ${message.outboundEmailId}`
			);
		}
		if (!this.madeDir) {
			await this.files.mkdir(this.dir);
			this.madeDir = true;
		}
		const name = `${this.route}-${message.outboundEmailId}.json`;
		await this.files.writeFile(
			join(this.dir, name),
			`${JSON.stringify(message, null, 2)}\n`
		);
		return `dry-run:${name}`;
	}
}

/** Both routes as dry runs into one folder: the only providers of this build. */
export function dryRunProviders(
	dir: string,
	files: FileWriter = nodeFiles
): EmailProviders {
	return {
		optin: new DryRunProvider(dir, "optin", files),
		cold: new DryRunProvider(dir, "cold", files),
	};
}
