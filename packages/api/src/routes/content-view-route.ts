import { isObjectId } from "@updatenight/db/object-id";
import type { Context } from "hono";
import {
	type ContentViewKind,
	recordContentView,
} from "../lib/content-views.ts";
import {
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";

// POST .../:id/view of a community post or news story: counts one open of
// its page, by the same identity and budget as an entry view. The author's
// own open answers ok but is not counted.
export function contentViewHandler(kind: ContentViewKind, param: string) {
	return async (c: Context<AppEnv>) => {
		const id = c.req.param(param) ?? "";
		if (!isObjectId(id)) {
			return c.json({ error: "Not found" }, 404);
		}
		const user = c.get("user");
		try {
			const result = await recordContentView(
				kind,
				id,
				publicWriteIdentity(c.req.raw.headers, user?.id),
				user?.id
			);
			if (result === "unavailable") {
				return c.json({ error: "Not found" }, 404);
			}
			return c.json({ ok: true, counted: result === "counted" });
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: error.message }, 429);
			}
			throw error;
		}
	};
}
