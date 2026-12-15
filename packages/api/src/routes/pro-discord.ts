import { Hono } from "hono";
import { z } from "zod";
import {
	claimMemberProDiscordInvite,
	defaultProDiscordDeps,
	getMemberProDiscordStatus,
	type ProDiscordDeps,
	ProDiscordError,
} from "../lib/discord/pro-group.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const claimSchema = z
	.object({
		rotate: z.boolean().optional(),
	})
	.optional();

export function createProDiscord(
	deps: ProDiscordDeps = defaultProDiscordDeps()
) {
	const route = new Hono<AppEnv>();
	route.use("*", requireUserMiddleware());

	route.get("/", async (c) => {
		const user = c.get("user") as { id: string };
		const status = await getMemberProDiscordStatus(deps, user.id);
		return c.json(status);
	});

	route.post("/invite", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = claimSchema.safeParse(
			await c.req.json().catch(() => ({}))
		);
		const rotate = parsed.success ? parsed.data?.rotate === true : false;
		try {
			const status = await claimMemberProDiscordInvite(deps, user.id, {
				rotate,
			});
			return c.json(status);
		} catch (error) {
			if (error instanceof ProDiscordError) {
				const status =
					error.status === 403 ||
					error.status === 429 ||
					error.status === 502 ||
					error.status === 503
						? error.status
						: 400;
				return c.json(
					{ error: error.message, reason: error.reason },
					status
				);
			}
			return c.json(
				{
					error:
						error instanceof Error
							? error.message
							: "Could not create Discord invite.",
				},
				400
			);
		}
	});

	return route;
}

export const proDiscord = createProDiscord();
