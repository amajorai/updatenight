import { zValidator } from "@hono/zod-validator";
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
		} catch (err: unknown) {
			const e = err as { code?: number };
			if (e.code === 11_000) {
				return c.json({ ok: true });
			}
			throw err;
		}
	}
);

export { waitlist };
