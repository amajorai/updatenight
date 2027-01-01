import { visitorCountry } from "@updatenight/config/visitor-country";
import { isObjectId } from "@updatenight/db/object-id";
import type { Context } from "hono";
import { isBotAgent } from "../lib/bot-agent.ts";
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
// own open and a bot's open of a post answer ok but are not counted.
export function contentViewHandler(kind: ContentViewKind, param: string) {
	return async (c: Context<AppEnv>) => {
		const id = c.req.param(param) ?? "";
		if (!isObjectId(id)) {
			return c.json({ error: "Not found" }, 404);
		}
		if (kind === "post" && isBotAgent(c.req.header("user-agent"))) {
			return c.json({ ok: true, counted: false });
		}
		const user = c.get("user");
		try {
			const result = await recordContentView(
				kind,
				id,
				publicWriteIdentity(c.req.raw.headers, user?.id),
				user?.id,
				visitorCountry(c.req.raw.headers)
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
