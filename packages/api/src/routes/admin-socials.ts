import { TREG_SOCIAL_PLATFORMS } from "@updatenight/db/social-treg";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import {
	completePairing,
	defaultTregDeps,
	disconnect,
	saveToken,
	selectOrg,
	socialsSwitchOn,
	startEmailSignIn,
	startPairing,
	type TregServiceDeps,
	verifyEmailSignIn,
} from "../lib/treg/auth.ts";
import { TregApiError } from "../lib/treg/client.ts";
import { sendPost } from "../lib/treg/dispatch.ts";
import {
	publicDispatch,
	removeAccount,
	saveAccount,
	socialsStatus,
	startLink,
} from "../lib/treg/service.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

// The admin Socials page (#139): posts to Update Night's own social accounts
// through Treg. Mounted at /api/admin/socials. Off, and answering 404 to
// everybody, until TREG_TOKEN_ENCRYPTION_KEY is set on the server.

export const SOCIALS_OFF = {
	error: "Socials is off on this server.",
	reason: "socials_off",
} as const;

const ACCOUNT_ID = /^[A-Za-z0-9_-]{1,80}$/;
const platform = z.enum(TREG_SOCIAL_PLATFORMS);

const accountBody = z.object({
	platform,
	label: z.string().trim().min(1).max(80),
	handle: z.string().trim().max(80).default(""),
	resourceRef: z.string().trim().max(200).default(""),
	tregConnectionId: z.number().int().nonnegative().nullable().default(null),
	enabled: z.boolean().default(true),
	defaultSuffix: z.string().trim().max(280).default(""),
	maxLength: z.number().int().min(40).max(25_000),
});

const postBody = z.object({
	text: z.string().trim().min(1).max(5000),
	accountIds: z.array(z.string().regex(ACCOUNT_ID)).min(1).max(20),
	linkUrl: z.string().max(2000).default(""),
	mediaUrl: z.string().max(2000).default(""),
});

const loginBody = z.object({ loginId: z.string().trim().min(4).max(200) });
const emailBody = z.object({ email: z.string().trim().email().max(254) });
const codeBody = emailBody.extend({ code: z.string().trim().min(1).max(32) });
const tokenBody = z.object({
	token: z.string().trim().min(8).max(1000),
	orgSlug: z.string().trim().max(100).optional(),
});
const orgBody = z.object({
	orgSlug: z.string().trim().min(1).max(100),
	orgName: z.string().trim().max(200).optional(),
});
const linkBody = z.object({ platform });

function statusOf(error: TregApiError): ContentfulStatusCode {
	if (error.status === 500 || error.status === 503 || error.status === 429) {
		return error.status;
	}
	return error.status > 500 ? 502 : 400;
}

type Handler = (c: Context<AppEnv>) => Promise<Response>;

/** Answers a TregApiError with its message; anything else is not caught. */
function answering(handler: Handler): Handler {
	return async (c) => {
		try {
			return await handler(c);
		} catch (error) {
			if (error instanceof TregApiError) {
				return c.json({ error: error.message }, statusOf(error));
			}
			throw error;
		}
	};
}

async function readBody<T extends z.ZodType>(
	c: Context<AppEnv>,
	schema: T
): Promise<z.infer<T> | null> {
	const parsed = schema.safeParse(await c.req.json().catch(() => null));
	return parsed.success ? parsed.data : null;
}

/** The admin Socials routes, mounted at /api/admin/socials. */
export function createAdminSocials(deps: TregServiceDeps = defaultTregDeps()) {
	const route = new Hono<AppEnv>();

	// Before the role check, so the answer is the same for everybody while the
	// feature is off.
	route.use("*", async (c, next) => {
		if (!socialsSwitchOn(await deps.settings())) {
			return c.json(SOCIALS_OFF, 404);
		}
		await next();
	});
	route.use("*", requireRoleMiddleware("admin"));

	const actor = (c: Context<AppEnv>): string => c.get("user")?.id ?? "";
	const invalid = (c: Context<AppEnv>, message: string) =>
		c.json({ error: message }, 400);

	route.get(
		"/",
		answering(async (c) => c.json(await socialsStatus(deps)))
	);

	route.post(
		"/auth/pairing/start",
		answering(async (c) => c.json(await startPairing(deps, actor(c))))
	);

	route.post(
		"/auth/pairing/complete",
		answering(async (c) => {
			const body = await readBody(c, loginBody);
			if (!body) {
				return invalid(c, "That sign-in was not found.");
			}
			return c.json(await completePairing(deps, actor(c), body.loginId));
		})
	);

	route.post(
		"/auth/email/start",
		answering(async (c) => {
			const body = await readBody(c, emailBody);
			if (!body) {
				return invalid(c, "Enter a valid email.");
			}
			await startEmailSignIn(deps, body.email);
			return c.json({ ok: true });
		})
	);

	route.post(
		"/auth/email/verify",
		answering(async (c) => {
			const body = await readBody(c, codeBody);
			if (!body) {
				return invalid(c, "Enter the email and the code.");
			}
			await verifyEmailSignIn(deps, actor(c), body);
			return c.json({ ok: true });
		})
	);

	route.post(
		"/auth/token",
		answering(async (c) => {
			const body = await readBody(c, tokenBody);
			if (!body) {
				return invalid(c, "Paste a Treg key.");
			}
			await saveToken(deps, actor(c), body);
			return c.json({ ok: true });
		})
	);

	route.patch(
		"/org",
		answering(async (c) => {
			const body = await readBody(c, orgBody);
			if (!body) {
				return invalid(c, "Choose a team.");
			}
			await selectOrg(deps, actor(c), body.orgSlug);
			return c.json({ ok: true });
		})
	);

	route.delete(
		"/auth",
		answering(async (c) => {
			await disconnect(deps, actor(c));
			return c.json({ ok: true });
		})
	);

	route.post(
		"/oauth/start",
		answering(async (c) => {
			const body = await readBody(c, linkBody);
			if (!body) {
				return invalid(c, "Choose a network.");
			}
			return c.json(await startLink(deps, body.platform));
		})
	);

	route.post(
		"/accounts",
		answering(async (c) => {
			const body = await readBody(c, accountBody);
			if (!body) {
				return invalid(c, "Check the account's fields.");
			}
			return c.json(
				{ account: await saveAccount(deps, actor(c), body, null) },
				201
			);
		})
	);

	route.patch(
		"/accounts/:id",
		answering(async (c) => {
			const id = c.req.param("id") ?? "";
			if (!ACCOUNT_ID.test(id)) {
				return c.json({ error: "That account was not found." }, 404);
			}
			const body = await readBody(c, accountBody);
			if (!body) {
				return invalid(c, "Check the account's fields.");
			}
			const account = await saveAccount(deps, actor(c), body, id);
			return account
				? c.json({ account })
				: c.json({ error: "That account was not found." }, 404);
		})
	);

	route.delete(
		"/accounts/:id",
		answering(async (c) => {
			const id = c.req.param("id") ?? "";
			const removed =
				ACCOUNT_ID.test(id) && (await removeAccount(deps, actor(c), id));
			return removed
				? c.json({ ok: true })
				: c.json({ error: "That account was not found." }, 404);
		})
	);

	route.post(
		"/post",
		answering(async (c) => {
			const body = await readBody(c, postBody);
			if (!body) {
				return invalid(c, "Write a post and choose an account.");
			}
			const dispatch = await sendPost(deps, actor(c), body);
			return c.json({ dispatch: publicDispatch(dispatch) });
		})
	);

	return route;
}

export const adminSocials = createAdminSocials();
