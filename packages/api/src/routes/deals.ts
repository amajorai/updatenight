import { zValidator } from "@hono/zod-validator";
import { DEAL_KINDS } from "@updatenight/types/deals";
import { Hono } from "hono";
import { z } from "zod";
import {
	ClickLimiter,
	DEALS_PAGE_DEFAULT,
	DEALS_PAGE_MAX,
	dealPage,
	decodeDealCursor,
	parseDealCountry,
	publicDealFilter,
	publicDealPipeline,
	visibleCampaignFilter,
} from "../lib/deals-query.ts";
import { publicWriteIdentity } from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";

const deals = new Hono<AppEnv>();
const campaigns = new Hono<AppEnv>();

const PUBLIC_CACHE = "public, max-age=60, s-maxage=60";
const CAMPAIGN_FIELDS =
	"slug name description startsAt endsAt countries kinds status";

type Row = Record<string, unknown> & { _id: unknown };

function withStringId(row: Row): Row {
	return { ...row, _id: String(row._id) };
}

// Open and upcoming campaigns, the soonest first.
campaigns.get("/", async (c) => {
	const { Campaign } = await import("@updatenight/db");
	const rows = (await Campaign.find(visibleCampaignFilter(new Date()))
		.select(CAMPAIGN_FIELDS)
		.sort({ startsAt: 1 })
		.lean()) as Row[];
	c.header("Cache-Control", PUBLIC_CACHE);
	return c.json({ campaigns: rows.map(withStringId) });
});

const listQuery = z.object({
	campaign: z.string().trim().max(100).optional(),
	country: z.string().trim().max(8).optional(),
	kind: z.enum(DEAL_KINDS).optional(),
	category: z.string().trim().max(100).optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(DEALS_PAGE_MAX)
		.default(DEALS_PAGE_DEFAULT),
	cursor: z.string().max(100).optional(),
});

// Published deals of open and upcoming campaigns that have not ended.
// country=SG returns deals for SG and worldwide deals; country=WW only the
// worldwide ones. Hero first, then pass, then featured, then the newest.
deals.get("/", zValidator("query", listQuery), async (c) => {
	const query = c.req.valid("query");
	const country = query.country ? parseDealCountry(query.country) : undefined;
	if (query.country && !country) {
		return c.json({ error: "country must be a two-letter code or WW" }, 400);
	}
	const offset = decodeDealCursor(query.cursor);
	if (offset === undefined) {
		return c.json({ error: "Invalid cursor" }, 400);
	}
	const now = new Date();
	const { Campaign, Deal } = await import("@updatenight/db");
	const campaignFilter = {
		...visibleCampaignFilter(now),
		...(query.campaign ? { slug: query.campaign } : {}),
	};
	const visible = (await Campaign.find(campaignFilter)
		.select("_id")
		.lean()) as Row[];
	if (query.campaign && visible.length === 0) {
		const known = await Campaign.exists({ slug: query.campaign });
		if (!known) {
			return c.json({ error: "Campaign not found" }, 404);
		}
	}
	c.header("Cache-Control", PUBLIC_CACHE);
	if (visible.length === 0) {
		return c.json({ deals: [] });
	}
	const page = { limit: query.limit, offset };
	const filter = publicDealFilter({
		campaignIds: visible.map((row) => row._id),
		country,
		kind: query.kind,
		category: query.category || undefined,
		now,
	});
	const rows = (await Deal.aggregate(
		publicDealPipeline(filter, page) as never[]
	)) as Row[];
	return c.json(dealPage(rows, page));
});

const clicks = new ClickLimiter();

// Counts a click on a published deal, once per visitor and deal in ten
// minutes. Always 204, so the answer says nothing about the deal.
deals.post("/:id{[a-fA-F0-9]{24}}/click", async (c) => {
	const id = c.req.param("id");
	const identity = publicWriteIdentity(
		c.req.raw.headers,
		c.get("user")?.id ?? null
	);
	if (clicks.admit(identity, id.toLowerCase(), Date.now())) {
		const { Deal } = await import("@updatenight/db");
		await Deal.updateOne(
			{ _id: id, status: "published" },
			{ $inc: { clicks: 1 } }
		);
	}
	return c.body(null, 204);
});

export { campaigns, deals };
