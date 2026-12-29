/**
 * The way out of the outreach mails, for anybody who holds the signed link of
 * one. No mailbox is needed for it:
 *
 * - GET  /u/:token      the List-Unsubscribe address opened in a browser:
 *                       leads on to the opt-out page, changes nothing
 * - POST /u/:token      the one-click unsubscribe of mail programs (RFC 8058)
 * - GET  /unsubscribe   where a link stands; changes nothing, because mail
 *                       scanners open every link
 * - POST /unsubscribe   stops the mails, from the page
 *
 * Mounted in front of the session lookup: the token is the only key. It works
 * also while sending is off. No handler logs a token.
 */
import {
	type NewsletterTokenKeys,
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import { serverSiteUrl } from "@updatenight/env/site";
import type { OutreachStore } from "@updatenight/scraper/outreach/store";
import { suppressAddress } from "@updatenight/scraper/outreach/suppression";
import type { OutreachTarget } from "@updatenight/scraper/outreach/types";
import { type Context, Hono } from "hono";
import type { AppEnv } from "../types.ts";

export interface OutreachOptOutDeps {
	keys: () => NewsletterTokenKeys | null;
	now: () => Date;
	/** The web app, where the opt-out page lives. */
	siteUrl: () => string;
	store: () => Promise<OutreachStore>;
}

const defaultDeps: OutreachOptOutDeps = {
	keys: () => readNewsletterTokenKeys(),
	now: () => new Date(),
	siteUrl: () => serverSiteUrl(),
	async store() {
		const { mongoOutreachStore } = await import(
			"../lib/outreach/mongo-store.ts"
		);
		return mongoOutreachStore();
	},
};

const NO_STORE = "no-store, no-cache, must-revalidate, max-age=0";
const NO_REFERRER = "no-referrer";

type Refusal = "invalid" | "unavailable";
type Link = { id: string; ok: true } | { ok: false; reason: Refusal };
type Found =
	| { ok: true; store: OutreachStore; target: OutreachTarget }
	| { ok: false; reason: Refusal };

function readLink(token: unknown, deps: OutreachOptOutDeps): Link {
	const keys = deps.keys();
	if (!keys) {
		return { ok: false, reason: "unavailable" };
	}
	const verdict = verifyNewsletterToken(
		keys,
		token,
		"outreach-opt-out",
		deps.now()
	);
	return verdict.ok
		? { id: verdict.claims.id, ok: true }
		: { ok: false, reason: "invalid" };
}

/** The target a token names, or why there is none. */
async function findTarget(
	token: unknown,
	deps: OutreachOptOutDeps
): Promise<Found> {
	const link = readLink(token, deps);
	if (!link.ok) {
		return link;
	}
	const store = await deps.store();
	const target = await store.getTarget(link.id);
	return target
		? { ok: true, store, target }
		: { ok: false, reason: "invalid" };
}

function refuse(c: Context<AppEnv>, reason: Refusal) {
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

export function createOutreachOptOutRoutes(
	deps: OutreachOptOutDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();

	const quiet = (c: Context<AppEnv>) => {
		c.header("Cache-Control", NO_STORE);
		// The address of these requests can hold the token.
		c.header("Referrer-Policy", NO_REFERRER);
	};

	// Puts the address on the suppression list and stops its target. Safe to
	// run twice. No rate limit: an opt-out must never be turned away.
	const optOut = async (c: Context<AppEnv>, token: unknown) => {
		const found = await findTarget(token, deps);
		if (!found.ok) {
			return refuse(c, found.reason);
		}
		await suppressAddress(found.store, {
			by: null,
			email: found.target.email,
			reason: "opt-out",
			withDomain: false,
		});
		return c.json({ unsubscribed: true });
	};

	routes.get("/u/:token", (c) => {
		quiet(c);
		const token = c.req.param("token");
		const page = `${deps.siteUrl()}/outreach/unsubscribe`;
		// Only a token that verified goes into the address of the page.
		return c.redirect(
			readLink(token, deps).ok
				? `${page}?token=${encodeURIComponent(token)}`
				: page,
			302
		);
	});

	routes.post("/u/:token", (c) => {
		quiet(c);
		return optOut(c, c.req.param("token"));
	});

	routes.get("/unsubscribe", async (c) => {
		quiet(c);
		const found = await findTarget(c.req.query("token"), deps);
		if (!found.ok) {
			return refuse(c, found.reason);
		}
		const { store, target } = found;
		return c.json({
			unsubscribed: await store.isSuppressed(target.emailHash, target.domain),
		});
	});

	routes.post("/unsubscribe", async (c) => {
		quiet(c);
		return optOut(c, await tokenOfBody(c));
	});

	return routes;
}

export const outreachOptOut = createOutreachOptOutRoutes();
