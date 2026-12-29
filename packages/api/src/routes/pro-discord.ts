import { createHash, randomBytes } from "node:crypto";
import type {
	MyProDiscord,
	ProDiscordJoinStart,
	ProDiscordReason,
} from "@updatenight/types/pro-discord";
import { Hono } from "hono";
import {
	type ProDiscordConfig,
	proDiscordConfig,
} from "../lib/pro-discord/config.ts";
import {
	authorizeUrl,
	DiscordError,
	type DiscordSignIn,
} from "../lib/pro-discord/discord.ts";
import {
	FREED,
	holdMs,
	isPro,
	type JobDeps,
	LEASE_MS,
	TOKEN_PURPOSE,
	takeAway,
	workOnSeat,
} from "../lib/pro-discord/job.ts";
import { liveJobDeps } from "../lib/pro-discord/server.ts";
import type { Seat } from "../lib/pro-discord/store.ts";
import {
	admitProDiscordJoin,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import { sealSecret } from "../lib/secret-box.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export interface ProDiscordRouteDeps {
	/** Counts one join against the member's budget. */
	admit: (userId: string) => Promise<void>;
	config: () => ProDiscordConfig | null;
	job: (config: ProDiscordConfig) => JobDeps;
	newState: () => string;
}

const SIGN_IN_MS = 10 * 60 * 1000;
/** A joined place older than this is looked at again when it is opened. */
const FRESH_MS = 5 * 60 * 1000;
const STATE = /^[A-Za-z0-9_-]{43}$/;
const CODE_MAX = 512;
const CARD = "/account#pro-discord";

const NOT_FOUND = { error: "Not found" } as const;

/** Only this hash of a sign-in state is stored. */
export function hashState(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}

const defaultDeps: ProDiscordRouteDeps = {
	admit: admitProDiscordJoin,
	config: proDiscordConfig,
	job: liveJobDeps,
	newState: () => randomBytes(32).toString("base64url"),
};

/** What the member sees; the Discord account id and the token stay here. */
async function view(userId: string, job: JobDeps): Promise<MyProDiscord> {
	const now = job.now();
	const [seat, subscription] = await Promise.all([
		job.store.find(userId),
		job.subscription(userId),
	]);
	const joined = seat?.state === "joined";
	if (joined && now.getTime() - (seat.checkedAt?.getTime() ?? 0) > FRESH_MS) {
		// They may have left the server; the job finds out within a minute.
		await job.store.markDue(userId, now);
	}
	return {
		endsAt:
			joined && seat.endingSince
				? new Date(
						seat.endingSince.getTime() + holdMs(subscription)
					).toISOString()
				: null,
		name: seat?.discordName ?? null,
		pro: isPro(subscription, now),
		reason: seat?.reason ?? null,
		state: seat?.state ?? "none",
		url: joined ? `https://discord.com/channels/${seat.guildId}` : null,
	};
}

/** The link was refused (used, too old, not all rights), or Discord is down. */
function signInReason(error: unknown): ProDiscordReason {
	return error instanceof DiscordError &&
		error.status >= 400 &&
		error.status < 500 &&
		error.status !== 429
		? "sign_in_again"
		: "discord_busy";
}

/**
 * Links the Discord account to the member's place and adds it at once. What
 * does not work now is done by the job, from what is saved here.
 */
async function linkAndJoin(
	userId: string,
	signIn: DiscordSignIn,
	config: ProDiscordConfig,
	job: JobDeps
): Promise<void> {
	const now = job.now();
	const leaseUntil = new Date(now.getTime() + LEASE_MS);
	const held = await job.store.claim(userId, now, leaseUntil);
	// Null: the job adds an earlier sign-in of this member right now.
	if (!held) {
		return;
	}
	if (held.state === "joined") {
		await job.store.save(userId, leaseUntil, {}, true);
		return;
	}
	const save = (patch: Partial<Seat>, release = false) =>
		job.store.save(userId, leaseUntil, patch, release);
	if (held.discordUserId && held.discordUserId !== signIn.id) {
		// One place per member: the first account gives up what it got.
		try {
			await takeAway(held, job.group);
		} catch {
			await save({ reason: "discord_busy" }, true);
			return;
		}
	}
	const sameAccount = held.discordUserId === signIn.id;
	const linked: Partial<Seat> = {
		// What an earlier try of the same account noted still counts.
		...(sameAccount ? {} : FREED),
		attempts: 0,
		discordName: signIn.name,
		discordUserId: signIn.id,
		guildId: sameAccount ? held.guildId : config.guildId,
		nextCheckAt: now,
		reason: null,
		roleId: sameAccount ? held.roleId : config.roleId,
		sealedToken: sealSecret(
			signIn.accessToken,
			config.clientSecret,
			TOKEN_PURPOSE
		),
		state: "joining",
		tokenExpiresAt: signIn.expiresAt,
	};
	const wrote = await save(linked);
	if (wrote === "taken") {
		await save({ ...FREED, reason: "discord_taken", state: "failed" }, true);
		return;
	}
	if (wrote === "saved") {
		await workOnSeat({ ...held, ...linked }, leaseUntil, job);
	}
}

/**
 * The private Discord group of Pro members. Every route is a 404 while the
 * group is off. A member joins through Discord's own sign-in, so the site
 * knows which account it gave the place to and can take exactly that back.
 */
export function createProDiscordRoutes(
	deps: ProDiscordRouteDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();

	// Discord sends the browser here, so every answer is a page to go to.
	routes.get("/callback", async (c) => {
		const config = deps.config();
		if (!config) {
			return c.json(NOT_FOUND, 404);
		}
		c.header("Cache-Control", "no-store");
		c.header("Referrer-Policy", "no-referrer");
		const back = `${config.siteOrigin}${CARD}`;
		const user = c.get("user");
		if (!user) {
			return c.redirect(`${config.siteOrigin}/login?redirect=%2Faccount`);
		}
		const job = deps.job(config);
		const state = c.req.query("state") ?? "";
		const code = c.req.query("code") ?? "";
		// The state is the member's own, once: a link started by somebody else
		// never adds their Discord account to this member's place.
		const own =
			STATE.test(state) &&
			(await job.store.takeSignIn(user.id, hashState(state), job.now()));
		if (!own) {
			await job.store.fail(user.id, "sign_in_again");
			return c.redirect(back);
		}
		if (!code || code.length > CODE_MAX) {
			await job.store.fail(user.id, "cancelled");
			return c.redirect(back);
		}
		if (!isPro(await job.subscription(user.id), job.now())) {
			return c.redirect(back);
		}
		let signIn: DiscordSignIn;
		try {
			signIn = await job.group.signIn(code);
		} catch (error) {
			await job.store.fail(user.id, signInReason(error));
			return c.redirect(back);
		}
		await linkAndJoin(user.id, signIn, config, job);
		return c.redirect(back);
	});

	routes.use("*", async (c, next) => {
		if (!deps.config()) {
			return c.json(NOT_FOUND, 404);
		}
		await next();
	});
	routes.use("*", requireUserMiddleware());

	routes.get("/me", async (c) => {
		const config = deps.config();
		const user = c.get("user");
		if (!(config && user)) {
			return c.json(NOT_FOUND, 404);
		}
		c.header("Cache-Control", "private, no-store");
		return c.json(await view(user.id, deps.job(config)));
	});

	// Join, and Retry: both start a fresh sign-in at Discord.
	routes.post("/join", async (c) => {
		const config = deps.config();
		const user = c.get("user");
		if (!(config && user)) {
			return c.json(NOT_FOUND, 404);
		}
		const job = deps.job(config);
		if (!isPro(await job.subscription(user.id), job.now())) {
			return c.json(
				{ error: "The Discord group is part of Pro.", reason: "pro_only" },
				403
			);
		}
		if ((await job.store.find(user.id))?.state === "joined") {
			return c.json({ error: "You have already joined." }, 409);
		}
		try {
			await deps.admit(user.id);
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: "Too many requests" }, 429);
			}
			throw error;
		}
		const state = deps.newState();
		await job.store.saveSignIn(
			user.id,
			hashState(state),
			new Date(job.now().getTime() + SIGN_IN_MS)
		);
		const answer: ProDiscordJoinStart = { url: authorizeUrl(config, state) };
		return c.json(answer);
	});

	return routes;
}

export const proDiscord = createProDiscordRoutes();
