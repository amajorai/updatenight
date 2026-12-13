/**
 * The newsletter links every email carries and the provider's webhook:
 *
 * - GET  /o/:token.gif  the open pixel: a 1x1 transparent GIF, never cached
 * - GET  /c/:token      a tracked click: a redirect to the link the signed
 *                       token points at, read from the stored issue
 * - GET  /u/:token      the List-Unsubscribe address opened in a browser:
 *                       leads on to the unsubscribe page, changes nothing
 * - POST /u/:token      the one-click unsubscribe of mail programs (RFC 8058)
 * - POST /events        useSend's delivery events (bounces, spam reports,
 *                       deliveries, failures), signed by useSend
 *                       (lib/usesend-webhook.ts)
 *
 * Mounted in front of the session lookup: none of them reads a session, and
 * every pixel load would otherwise cost one. A bad token gets the same
 * pixel and a redirect to the site: nothing here says why a token failed.
 * No handler logs a token, an address or a body.
 */
import {
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
	deliveryOfUseSendCall,
	isUseSendDelivery,
} from "../lib/usesend-webhook.ts";
import type { AppEnv } from "../types.ts";

const newsletterTracking = new Hono<AppEnv>();

const NO_STORE = "no-store, no-cache, must-revalidate, max-age=0";
const NO_REFERRER = "no-referrer";
const MAX_TOKEN_LENGTH = 200;
const MAX_EVENT_BYTES = 64 * 1024;
const GIF_SUFFIX = ".gif";
const DEFAULT_SITE_URL = "https://app.updatenight.com";

/** The smallest transparent GIF, 43 bytes. */
export const TRANSPARENT_GIF = Uint8Array.from(
	Buffer.from(
		"R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==",
		"base64"
	)
);

const scraper = () => import("@updatenight/scraper");

/** A token as it arrives in a path, or null when it cannot be one. */
function pathToken(value: string | undefined): string | null {
	return value && value.length <= MAX_TOKEN_LENGTH ? value : null;
}

/** The site the reader lands on when a link does not work. */
async function siteUrl(): Promise<string> {
	const { loadNewsletterSettings } = await scraper();
	try {
		return loadNewsletterSettings().siteUrl;
	} catch {
		return DEFAULT_SITE_URL;
	}
}

newsletterTracking.get("/o/:file", async (c) => {
	const file = c.req.param("file");
	const token = pathToken(
		file.endsWith(GIF_SUFFIX) ? file.slice(0, -GIF_SUFFIX.length) : file
	);
	if (token) {
		const { recordOpen } = await scraper();
		// The pixel never fails, whatever happens to the count.
		await recordOpen(token).catch(() => false);
	}
	return c.body(TRANSPARENT_GIF, 200, {
		"Content-Type": "image/gif",
		"Content-Length": String(TRANSPARENT_GIF.byteLength),
		"Cache-Control": NO_STORE,
		Pragma: "no-cache",
		"Referrer-Policy": NO_REFERRER,
	});
});

newsletterTracking.get("/c/:token", async (c) => {
	const token = pathToken(c.req.param("token"));
	let target: string | null = null;
	if (token) {
		const { recordClick } = await scraper();
		target = await recordClick(token).catch(() => null);
	}
	c.header("Cache-Control", NO_STORE);
	// The address of this request holds the token: the page it leads to
	// must not see it.
	c.header("Referrer-Policy", NO_REFERRER);
	return c.redirect(target ?? (await siteUrl()), 302);
});

newsletterTracking.get("/u/:token", async (c) => {
	const token = pathToken(c.req.param("token"));
	c.header("Cache-Control", NO_STORE);
	c.header("Referrer-Policy", NO_REFERRER);
	const site = await siteUrl();
	const verdict = verifyNewsletterToken(
		readNewsletterTokenKeys(),
		token,
		"manage",
		new Date()
	);
	// A link that does not verify opens the unsubscribe page without a
	// token, which says what to do next. That page is served whether or not
	// the newsletter is public; the archive is not.
	if (!(verdict.ok && token)) {
		return c.redirect(`${site}/newsletter/unsubscribe`, 302);
	}
	// Only a token that verified goes into the address of the page.
	const { unsubscribePageUrl } = await scraper();
	return c.redirect(unsubscribePageUrl({ siteUrl: site }, token), 302);
});

// Mail programs post here when the reader presses their own unsubscribe
// button. No rate limit: an unsubscribe must never be turned away.
newsletterTracking.post("/u/:token", async (c) => {
	c.header("Cache-Control", NO_STORE);
	const token = pathToken(c.req.param("token"));
	const { unsubscribeReader } = await scraper();
	const result = await unsubscribeReader(token);
	if (result.ok) {
		return c.json({ ok: true, unsubscribed: true });
	}
	return result.reason === "unavailable"
		? c.json(
				{
					error: "Unsubscribing is not available right now.",
					reason: "unavailable",
				},
				503
			)
		: c.json(
				{ error: "This unsubscribe link is not valid.", reason: "invalid" },
				400
			);
});

newsletterTracking.post(
	"/events",
	bodyLimit({
		maxSize: MAX_EVENT_BYTES,
		onError: (c) => c.json({ error: "Too large" }, 413),
	}),
	async (c) => {
		const body = await c.req.text();
		const {
			NEWSLETTER_WEBHOOK_SECRET_ENV,
			applyProviderEvent,
			providerEventOf,
		} = await scraper();
		const delivery = deliveryOfUseSendCall(
			c.req.raw.headers,
			body,
			process.env[NEWSLETTER_WEBHOOK_SECRET_ENV],
			new Date()
		);
		if (!isUseSendDelivery(delivery)) {
			// Fail closed, and the same answer for every reason.
			return c.json({ error: "Invalid signature" }, 401);
		}
		// The id of the call is in the signed body (and the same on each try).
		const event = providerEventOf(body);
		if (!event) {
			return c.json({ ok: true, applied: false });
		}
		return c.json({ ok: true, applied: await applyProviderEvent(event) });
	}
);

export { newsletterTracking };
