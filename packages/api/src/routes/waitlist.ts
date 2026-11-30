import { zValidator } from "@hono/zod-validator";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { Hono } from "hono";
import { z } from "zod";
import { connectedDb } from "../lib/connected-db.ts";

const waitlist = new Hono();

waitlist.post(
	"/",
	zValidator(
		"json",
		z.object({
			email: z.string().email(),
			source: z.string().optional(),
		})
	),
	async (c) => {
		const { Waitlist } = await connectedDb();
		const { email, source } = c.req.valid("json");
		try {
			await Waitlist.create({ email, source });
			return c.json({ ok: true });
		} catch (error) {
			if (isDuplicateKeyError(error)) {
				return c.json({ ok: true });
			}
			throw error;
		}
	}
);

export { waitlist };
