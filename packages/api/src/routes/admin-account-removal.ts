import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
	type RemovalFailure,
	removeAccount,
	removeAccounts,
} from "../lib/account-removal/remove-account.ts";
import type { AppEnv } from "../types.ts";

/** Most accounts deleted by one request, and most named in its answer. */
const MAX_ACCOUNTS = 100;
const MAX_NAMED = 3;

const idsSchema = z.object({
	ids: z.array(z.string().min(1).max(64)).min(1).max(MAX_ACCOUNTS),
});

/** One text for the admin: how many are still there, who, and why. */
function failureText(failed: readonly RemovalFailure[], asked: number): string {
	const named = failed
		.slice(0, MAX_NAMED)
		.map(({ error, name }) => `${name}: ${error}`)
		.join(" ");
	const more = failed.length - MAX_NAMED;
	const rest = more > 0 ? ` And ${more} more.` : "";
	return `${failed.length} of ${asked} accounts are not deleted. ${named}${rest}`;
}

// Mounted by admin.ts, behind its guard: only admins get here.
export const adminAccountRemoval = new Hono<AppEnv>();

adminAccountRemoval.post(
	"/users/bulk-delete",
	zValidator("json", idsSchema),
	async (c) => {
		const actor = c.get("user") as { id: string };
		const ids = [...new Set(c.req.valid("json").ids)];
		const failed = await removeAccounts(ids, {
			actorId: actor.id,
			headers: c.req.raw.headers,
		});
		if (failed.length === 0) {
			return c.json({ ok: true });
		}
		return c.json(
			{
				error: failureText(failed, ids.length),
				failed: failed.map(({ error, id }) => ({ error, id })),
			},
			409
		);
	}
);

adminAccountRemoval.delete("/users/:id", async (c) => {
	const actor = c.get("user") as { id: string };
	const failure = await removeAccount(c.req.param("id"), {
		actorId: actor.id,
		headers: c.req.raw.headers,
	});
	return failure
		? c.json({ error: failure.error }, failure.status)
		: c.json({ ok: true });
});
