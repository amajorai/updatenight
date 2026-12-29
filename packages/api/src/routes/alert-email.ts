/**
 * The way out of the follow and reply alert mails, for anybody who holds the
 * signed link of one:
 *
 * - GET  /u/:token      the List-Unsubscribe address opened in a browser:
 *                       leads on to the unsubscribe page, changes nothing
 * - POST /u/:token      the one-click unsubscribe of mail programs (RFC 8058)
 * - GET  /unsubscribe   what a link is about and where it stands; changes
 *                       nothing, because mail scanners open every link
 * - POST /unsubscribe   turns that kind of mail off, from the page
 *
 * Mounted in front of the session lookup: the token is the only key. It
 * works also while the mails themselves are off. No handler logs a token.
 */
import {
	alertTokenPurpose,
	type NewsletterTokenKeys,
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import { serverSiteUrl } from "@updatenight/env/site";
import {
	type AlertEmailLink,
	EMAIL_ALERT_TYPES,
	type EmailAlertType,
} from "@updatenight/types/alerts";
import { type Context, Hono } from "hono";
import { alertUnsubscribePageUrl } from "../lib/alerts/email.ts";
import { readEmailOff, saveEmailChoice } from "../lib/alerts/store.ts";
import type { AppEnv } from "../types.ts";

export interface AlertEmailLinkDeps {
	keys: () => NewsletterTokenKeys | null;
	now: () => Date;
	readEmailOff: typeof readEmailOff;
	saveEmailChoice: typeof saveEmailChoice;
	siteUrl: () => string;
}

const defaultDeps: AlertEmailLinkDeps = {
	keys: () => readNewsletterTokenKeys(),
	now: () => new Date(),
	readEmailOff,
	saveEmailChoice,
	siteUrl: () => serverSiteUrl(),
};

const NO_STORE = "no-store, no-cache, must-revalidate, max-age=0";
const NO_REFERRER = "no-referrer";

type Link =
	| { kind: EmailAlertType; ok: true; userId: string }
	| { ok: false; reason: "invalid" | "unavailable" };

/** What a token turns off, and for whom; the token says both. */
function readLink(token: unknown, deps: AlertEmailLinkDeps): Link {
	const keys = deps.keys();
	if (!keys) {
		return { ok: false, reason: "unavailable" };
	}
	for (const kind of EMAIL_ALERT_TYPES) {
		const verdict = verifyNewsletterToken(
			keys,
			token,
			alertTokenPurpose(kind),
			deps.now()
		);
		if (verdict.ok) {
			return { kind, ok: true, userId: verdict.claims.id };
		}
	}
	return { ok: false, reason: "invalid" };
}

function refuse(c: Context<AppEnv>, reason: "invalid" | "unavailable") {
	return reason === "unavailable"
		? c.json(
				{ error: "Unsubscribing is not available right now.", reason },
				503
			)
		: c.json({ error: "This unsubscribe link is not valid.", reason }, 400);
}

async function tokenOfBody(c: Context<AppEnv>): Promise<unknown> {
	try {
		const body: unknown = await c.req.json();
		return body && typeof body === "object" && "token" in body
			? body.token
			: null;
	} catch {
		return null;
	}
}

export function createAlertEmailLinkRoutes(
	deps: AlertEmailLinkDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();

	const quiet = (c: Context<AppEnv>) => {
		c.header("Cache-Control", NO_STORE);
		// The address of these requests can hold the token.
		c.header("Referrer-Policy", NO_REFERRER);
	};

	routes.get("/u/:token", (c) => {
		quiet(c);
		const token = c.req.param("token");
		// Only a token that verified goes into the address of the page.
		const page = readLink(token, deps).ok
			? alertUnsubscribePageUrl(deps.siteUrl(), token)
			: alertUnsubscribePageUrl(deps.siteUrl());
		return c.redirect(page, 302);
	});

	// Mail programs post here when the reader presses their own unsubscribe
	// button. No rate limit: an unsubscribe must never be turned away.
	routes.post("/u/:token", async (c) => {
		quiet(c);
		const link = readLink(c.req.param("token"), deps);
		if (!link.ok) {
			return refuse(c, link.reason);
		}
		await deps.saveEmailChoice(link.userId, { [link.kind]: false });
		return c.json({ ok: true, unsubscribed: true });
	});

	routes.get("/unsubscribe", async (c) => {
		quiet(c);
		const link = readLink(c.req.query("token"), deps);
		if (!link.ok) {
			return refuse(c, link.reason);
		}
		const off = await deps.readEmailOff(link.userId);
		const answer: AlertEmailLink = {
			type: link.kind,
			unsubscribed: off.includes(link.kind),
		};
		return c.json(answer);
	});

	routes.post("/unsubscribe", async (c) => {
		quiet(c);
		const link = readLink(await tokenOfBody(c), deps);
		if (!link.ok) {
			return refuse(c, link.reason);
		}
		await deps.saveEmailChoice(link.userId, { [link.kind]: false });
		const answer: AlertEmailLink = { type: link.kind, unsubscribed: true };
		return c.json(answer);
	});

	return routes;
}

export const alertEmailLinks = createAlertEmailLinkRoutes();
