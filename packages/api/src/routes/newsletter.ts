/**
 * The public newsletter routes: subscribe, confirm (which also links the
 * reader to the signed-in member whose address it is), the cadence settings of
 * a reader (by signed link) and of a member (by session), unsubscribe, and
 * the archive of sent issues. The tracking links and the provider webhook
 * live in newsletter-tracking.ts, in front of the session lookup.
 *
 * The signed token is the only key a reader without an account has. It is
 * checked again on every request, and the reader is read as stored now. A
 * GET never changes anything: mail scanners open every link of an email,
 * so the confirm and unsubscribe pages ask, then POST. No handler here logs
 * a token, an address or a body.
 *
 * Every route that takes a signup or serves the archive answers 404 while
 * the newsletter is not public (newsletterPublicOnly). Unsubscribing, and
 * the read of a reader's settings that the unsubscribe page makes, never
 * depend on that switch.
 */
import {
	type NewsletterTokenPurpose,
	readNewsletterTokenKeys,
	verifyNewsletterToken,
} from "@updatenight/db/newsletter-tokens";
import { ARCHIVE_KINDS } from "@updatenight/types/newsletter";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import {
	admitNewsletterWrite,
	PublicWriteLimitError,
	visitorIdentity,
	visitorNetwork,
} from "../lib/public-writes.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import { newsletterPublicOnly } from "../middleware/newsletter-public.ts";
import type { AppEnv } from "../types.ts";

const newsletter = new Hono<AppEnv>();
const publicOnly = newsletterPublicOnly();

type Ctx = Context<AppEnv>;
type Failure = "bad_address" | "expired" | "invalid" | "plan" | "unavailable";

const NO_STORE = "no-store";
const NO_REFERRER = "no-referrer";
const MAX_TOKEN_LENGTH = 200;
const MAX_EMAIL_FIELD = 320;
const DEFAULT_PAGE = 12;
const JSON_TYPE_RE = /^application\/json\s*(;|$)/i;

const tokenField = z.string().min(1).max(MAX_TOKEN_LENGTH);
const subscribeInput = z.object({
	email: z.string().max(MAX_EMAIL_FIELD),
	source: z.string().max(40).optional(),
});
const confirmInput = z.object({ token: tokenField });
const cadencesInput = z.object({
	weekly: z.boolean(),
	daily: z.boolean(),
	// Only sent by a page that offers the For You edition.
	forYou: z.boolean().optional(),
});
const readerCadencesInput = cadencesInput.extend({ token: tokenField });
const archiveQuery = z.object({
	kind: z.enum(ARCHIVE_KINDS).optional(),
	before: z.string().datetime({ offset: true }).optional(),
	limit: z.coerce.number().int().min(1).max(50).default(DEFAULT_PAGE),
});

const FAILURES: Record<Failure, { error: string; status: 400 | 402 | 503 }> = {
	bad_address: { status: 400, error: "Enter a valid email address." },
	invalid: {
		status: 400,
		error: "This link is not valid. Use the link from your latest email.",
	},
	expired: {
		status: 400,
		error: "This link has expired. Subscribe again to get a new one.",
	},
	plan: {
		status: 402,
		error: "The daily digest is part of the paid plans.",
	},
	unavailable: {
		status: 503,
		error: "The newsletter is not available right now. Try again later.",
	},
};

// A forged, damaged and wrong-purpose token all get the same answer.
function refuse(c: Ctx, reason: Failure) {
	const failure = FAILURES[reason];
	return c.json({ error: failure.error, reason }, failure.status);
}

const scraper = () => import("@updatenight/scraper");

async function jsonBody(c: Ctx): Promise<unknown> {
	return await c.req.json().catch(() => null);
}

/**
 * True when the request says its body is JSON. A page of another site can
 * make a visitor's browser post a form or plain text here without asking,
 * and that request would count for the visitor's address, not the page's.
 * A JSON body needs the browser to ask first (a preflight), and the CORS
 * rule of the server only says yes to our own site.
 */
function saysJson(c: Ctx): boolean {
	return JSON_TYPE_RE.test(c.req.header("content-type")?.trim() ?? "");
}

/**
 * Why a token cannot be used for `purpose`, or null for one this server
 * signed for it. Only the signature is checked here, with no database and
 * no budget: a made-up token costs its sender nothing, so it must not be
 * charged to the budget that every reader's confirm and settings requests
 * share. The reader functions check the token again and read the row.
 */
function tokenFailure(
	token: string,
	purpose: NewsletterTokenPurpose
): Failure | null {
	const verdict = verifyNewsletterToken(
		readNewsletterTokenKeys(),
		token,
		purpose,
		new Date()
	);
	if (verdict.ok) {
		return null;
	}
	if (verdict.reason === "not_configured") {
		return "unavailable";
	}
	return verdict.reason === "expired" ? "expired" : "invalid";
}

/**
 * Admits one request, or answers 429. Null when it may go on.
 *
 * A subscribe is counted by network address also for a signed-in caller:
 * an account costs nothing to make and needs no verified address, so a new
 * account must not be a new budget of confirmation emails. For an IPv6
 * caller it is counted twice, for its /64 and for the /48 around it.
 */
async function admit(c: Ctx, kind: "link" | "subscribe") {
	const userId = kind === "subscribe" ? null : (c.get("user")?.id ?? null);
	const { headers } = c.req.raw;
	try {
		await admitNewsletterWrite(
			kind,
			visitorIdentity(headers, userId),
			kind === "subscribe" ? visitorNetwork(headers) : null
		);
		return null;
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: "Too many requests. Try again later." }, 429);
		}
		throw error;
	}
}

// Every answer here is about one reader or one session.
newsletter.use("*", async (c, next) => {
	await next();
	c.header("Cache-Control", NO_STORE);
	c.header("Referrer-Policy", NO_REFERRER);
});

// The answer is the same whether or not the address was known.
newsletter.post("/subscribe", publicOnly, async (c) => {
	if (!saysJson(c)) {
		return c.json({ error: "Send the request as JSON." }, 415);
	}
	const input = subscribeInput.safeParse(await jsonBody(c));
	if (!input.success) {
		return refuse(c, "bad_address");
	}
	const limited = await admit(c, "subscribe");
	if (limited) {
		return limited;
	}
	const { subscribeReader } = await scraper();
	const result = await subscribeReader(input.data);
	return result.ok ? c.json({ ok: true }) : refuse(c, result.reason);
});

newsletter.post("/confirm", publicOnly, async (c) => {
	if (!saysJson(c)) {
		return c.json({ error: "Send the request as JSON." }, 415);
	}
	const input = confirmInput.safeParse(await jsonBody(c));
	if (!input.success) {
		return refuse(c, "invalid");
	}
	const failure = tokenFailure(input.data.token, "confirm");
	if (failure) {
		return refuse(c, failure);
	}
	const limited = await admit(c, "link");
	if (limited) {
		return limited;
	}
	const { confirmReader, linkConfirmedReader } = await scraper();
	const result = await confirmReader(input.data.token);
	if (!result.ok) {
		return refuse(c, result.reason);
	}
	// A signed-in member who opens the link mailed to the address of their
	// account showed that the mailbox is theirs: the reader is linked to
	// that account, so the site shows them as subscribed. The answer is the
	// same with and without a session, linked or not, and a link that could
	// not be made does not undo the confirmation (opening the link again
	// tries once more).
	const memberId = c.get("user")?.id;
	if (memberId) {
		await linkConfirmedReader(input.data.token, memberId).catch(
			() => undefined
		);
	}
	return c.json({ ok: true, email: result.value.email });
});

// Only reads. The unsubscribe page asks it too, so it is served while the
// newsletter is not public; the change below is a signup and is not.
newsletter.get("/preferences", async (c) => {
	const token = tokenField.safeParse(c.req.query("token"));
	if (!token.success) {
		return refuse(c, "invalid");
	}
	const { readerPreferences } = await scraper();
	const result = await readerPreferences(token.data);
	return result.ok ? c.json(result.value) : refuse(c, result.reason);
});

newsletter.post("/preferences", publicOnly, async (c) => {
	const input = readerCadencesInput.safeParse(await jsonBody(c));
	if (!input.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
	const failure = tokenFailure(input.data.token, "manage");
	if (failure) {
		return refuse(c, failure);
	}
	const limited = await admit(c, "link");
	if (limited) {
		return limited;
	}
	const { updateReaderPreferences } = await scraper();
	const { token, weekly, daily, forYou } = input.data;
	const result = await updateReaderPreferences(token, {
		weekly,
		daily,
		...(forYou === undefined ? {} : { forYou }),
	});
	return result.ok ? c.json(result.value) : refuse(c, result.reason);
});

/** The token of an unsubscribe request: from the address, else the body. */
async function unsubscribeToken(c: Ctx): Promise<unknown> {
	const fromQuery = c.req.query("token");
	if (fromQuery || c.req.method !== "POST") {
		return fromQuery;
	}
	const type = c.req.header("content-type") ?? "";
	if (type.includes("application/json")) {
		const body = await jsonBody(c);
		return body && typeof body === "object" && "token" in body
			? body.token
			: undefined;
	}
	if (
		type.includes("application/x-www-form-urlencoded") ||
		type.includes("multipart/form-data")
	) {
		const form = await c.req.parseBody().catch(() => null);
		return form?.token;
	}
	return;
}

// The unsubscribe page reads this. It changes nothing.
newsletter.get("/unsubscribe", async (c) => {
	const token = tokenField.safeParse(await unsubscribeToken(c));
	if (!token.success) {
		return refuse(c, "invalid");
	}
	const { unsubscribeStatus } = await scraper();
	const result = await unsubscribeStatus(token.data);
	return result.ok ? c.json(result.value) : refuse(c, result.reason);
});

// Unsubscribes at once from every cadence. No rate limit: an unsubscribe
// must never be turned away, and each one is a single small write.
newsletter.post("/unsubscribe", async (c) => {
	const token = tokenField.safeParse(await unsubscribeToken(c));
	if (!token.success) {
		return refuse(c, "invalid");
	}
	const { unsubscribeReader } = await scraper();
	const result = await unsubscribeReader(token.data);
	return result.ok
		? c.json({ ok: true, unsubscribed: true })
		: refuse(c, result.reason);
});

// The member's own settings. The guard answers 401 without a session and
// 403 for a change from an untrusted origin.
newsletter.use("/me", publicOnly);
newsletter.use("/me", requireUserMiddleware());

newsletter.get("/me", async (c) => {
	const user = c.get("user") as { id: string };
	const { memberNewsletter } = await scraper();
	const found = await memberNewsletter(user.id);
	return c.json(found ?? { preferences: null, dailyAvailable: false });
});

newsletter.put("/me", async (c) => {
	const input = cadencesInput.safeParse(await jsonBody(c));
	if (!input.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
	// Turning the weekly digest on can send a confirmation email to an
	// address nobody proved (an account whose address is not verified is
	// treated as the form is), so it is a subscribe of this network address
	// as well, asked first: a refused one is not charged as a link.
	const limited =
		(input.data.weekly ? await admit(c, "subscribe") : null) ??
		(await admit(c, "link"));
	if (limited) {
		return limited;
	}
	const user = c.get("user") as { id: string };
	const { updateMemberNewsletter } = await scraper();
	const result = await updateMemberNewsletter(user.id, input.data);
	if (!result.ok) {
		return result.reason === "invalid"
			? c.json({ error: "Unauthorized" }, 401)
			: refuse(c, result.reason);
	}
	return c.json(result.value);
});

newsletter.get("/issues", publicOnly, async (c) => {
	const query = archiveQuery.safeParse(c.req.query());
	if (!query.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
	const { listPublicIssues } = await scraper();
	const { kind, before, limit } = query.data;
	return c.json(
		await listPublicIssues({
			kind,
			limit,
			...(before ? { before: new Date(before) } : {}),
		})
	);
});

newsletter.get("/issues/:slug", publicOnly, async (c) => {
	const { publicIssue } = await scraper();
	const issue = await publicIssue(
		c.req.param("slug"),
		c.get("user")?.id ?? null
	);
	return issue ? c.json(issue) : c.json({ error: "Not found" }, 404);
});

export { newsletter };
