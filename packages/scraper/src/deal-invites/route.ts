/**
 * The send boundary. Every invite or reminder reaches a provider only
 * through sendRouted, which picks the route from the contact's consent and
 * refuses anything that breaks the email rules:
 * - a contact without consentAt and consentSource never reaches useSend,
 *   whatever the caller passes (scraped addresses go the cold route);
 * - the cold route is refused while its off switch (coldPathEnabled) is off;
 * - an opted out, bounced or complained contact gets nothing;
 * - the provider in a route's slot must serve that route, and the From
 *   header is the route's own;
 * - the message goes to the contact's own address only;
 * - the subject starts with exactly "<ADV>" and the one-click unsubscribe
 *   headers are present.
 */
import {
	MERCHANT_CONSENT_SOURCES,
	type MerchantConsentSource,
} from "@updatenight/types/deals";
import type { DealInviteConfig } from "./config.ts";
import type {
	EmailProviders,
	OutboundMessage,
	ProviderRoute,
} from "./provider.ts";
import type { InviteContact } from "./store.ts";

/** Singapore Spam Control Act label; the subject starts with exactly this. */
export const ADV_LABEL = "<ADV>";

const LINE_BREAK_RE = /[\r\n]/;
const LIST_UNSUBSCRIBE_RE = /^<https:\/\/[^<>\s]+>$/;
export const ONE_CLICK_POST = "List-Unsubscribe=One-Click";

export class SendRefusedError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SendRefusedError";
	}
}

export function isConsentSource(
	value: unknown
): value is MerchantConsentSource {
	return (MERCHANT_CONSENT_SOURCES as readonly unknown[]).includes(value);
}

/** True when the contact opted in: a valid consent time and a known source. */
export function hasConsent(contact: InviteContact): boolean {
	const at = contact.consentAt;
	return (
		at instanceof Date &&
		!Number.isNaN(at.getTime()) &&
		isConsentSource(contact.consentSource)
	);
}

/** useSend only for an opted-in contact that did not opt out; else cold. */
export function routeFor(contact: InviteContact): ProviderRoute {
	return !contact.optedOut && hasConsent(contact) ? "optin" : "cold";
}

/** A message before routing: sendRouted sets the route and the From header. */
export type RoutableMessage = Omit<
	OutboundMessage,
	"consent" | "from" | "route"
>;

/** The settings sendRouted reads: the cold off switch and From per route. */
export type RouteSettings = Pick<
	DealInviteConfig,
	"coldPathEnabled" | "fromByRoute"
>;

/** Throws unless the message carries the <ADV> subject and one-click unsubscribe. */
export function assertCompliantMessage(message: RoutableMessage): void {
	if (!message.subject.startsWith(ADV_LABEL)) {
		throw new SendRefusedError(`Subject must start with ${ADV_LABEL}`);
	}
	if (LINE_BREAK_RE.test(message.subject)) {
		throw new SendRefusedError("Subject must be one line");
	}
	const listUnsubscribe = message.headers["List-Unsubscribe"] ?? "";
	if (!LIST_UNSUBSCRIBE_RE.test(listUnsubscribe)) {
		throw new SendRefusedError("List-Unsubscribe must be one https link");
	}
	if (message.headers["List-Unsubscribe-Post"] !== ONE_CLICK_POST) {
		throw new SendRefusedError(
			`List-Unsubscribe-Post must be ${ONE_CLICK_POST}`
		);
	}
}

export interface RoutedSend {
	provider: string;
	providerId: string;
	route: ProviderRoute;
}

/**
 * The only way to hand an invite to a provider. The route comes from the
 * contact, never from the caller, and the useSend route checks consent again
 * on its own so a wrong route or a swapped provider cannot reach useSend.
 */
export async function sendRouted(
	providers: EmailProviders,
	contact: InviteContact,
	message: RoutableMessage,
	settings: RouteSettings
): Promise<RoutedSend> {
	if (contact.optedOut || contact.bounced || contact.complained) {
		throw new SendRefusedError(
			"Contact opted out, bounced or complained: no email"
		);
	}
	if (message.to.trim().toLowerCase() !== contact.email.trim().toLowerCase()) {
		throw new SendRefusedError("Message address is not the contact's address");
	}
	assertCompliantMessage(message);
	const route = routeFor(contact);
	if (route === "cold" && settings.coldPathEnabled !== true) {
		throw new SendRefusedError("No consent and the cold path is off: no email");
	}
	const provider = providers[route];
	if (provider.route !== route) {
		throw new SendRefusedError(
			`Provider ${provider.name} serves the ${provider.route} route, not ${route}`
		);
	}
	if (provider.route === "optin" && !hasConsent(contact)) {
		throw new SendRefusedError(
			"No consent: a scraped contact never goes through useSend"
		);
	}
	// The opt-in travels with a useSend message, read from the stored contact
	// here. A cold message never carries one, whatever the caller passed.
	const consent =
		route === "optin" && contact.consentAt && contact.consentSource
			? {
					at: contact.consentAt.toISOString(),
					source: contact.consentSource,
				}
			: undefined;
	const providerId = await provider.send({
		...message,
		consent,
		from: settings.fromByRoute[route],
		route,
	});
	return { route, provider: provider.name, providerId };
}
