import { isDealSlot } from "@updatenight/config";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

/**
 * What the setup form after checkout has to know about its link: which
 * placement was bought, for which kind of entry, the entry it shows now, and
 * the details the sponsor saved before.
 * Saving the form is in sponsorships.ts.
 */
const sponsorshipSetup = new Hono<AppEnv>();

const MAX_TOKEN_LENGTH = 200;
const ENDED = new Set(["canceled", "expired"]);

/** The sponsor's own details, as the form saves them. */
const DETAILS = [
	"adCopy",
	"companyName",
	"ctaText",
	"ctaUrl",
	"logoUrl",
	"websiteUrl",
] as const;

type SavedDetails = Partial<Record<(typeof DETAILS)[number], string>>;

interface SetupRow extends SavedDetails {
	entryId?: unknown;
	kind?: string;
	slot: string;
	status?: string;
}

interface SetupEntry {
	_id: unknown;
	kind: string;
	name: string;
	slug: string;
}

function savedDetails(row: SetupRow): SavedDetails {
	return Object.fromEntries(
		DETAILS.flatMap((field) => (row[field] ? [[field, row[field]]] : []))
	);
}

/** The linked entry, while visitors can see it. */
async function shownEntry(entryId: unknown) {
	if (!entryId) {
		return null;
	}
	const { Entry } = await import("@updatenight/db");
	const entry = (await Entry.findOne({ _id: entryId, status: "published" })
		.select({ kind: 1, name: 1, slug: 1 })
		.lean()) as SetupEntry | null;
	return entry
		? {
				id: String(entry._id),
				kind: entry.kind,
				name: entry.name,
				slug: entry.slug,
			}
		: null;
}

sponsorshipSetup.get("/onboard", async (c) => {
	// The token opens the form, so an answer to it is kept nowhere.
	c.header("Cache-Control", "private, no-store");
	const token = c.req.query("token");
	if (!token) {
		return c.json({ error: "Missing token" }, 400);
	}
	if (token.length > MAX_TOKEN_LENGTH) {
		return c.json({ error: "Invalid token" }, 404);
	}

	const { Sponsorship } = await import("@updatenight/db");
	// Only these fields are read: the buyer's address and the payment stay out.
	const row = (await Sponsorship.findOne({ onboardToken: token })
		.select({
			entryId: 1,
			kind: 1,
			slot: 1,
			status: 1,
			...Object.fromEntries(DETAILS.map((field) => [field, 1])),
		})
		.lean()) as SetupRow | null;

	// A deal slot has a token too, and it opens nothing here either.
	if (!row || isDealSlot(row.slot)) {
		return c.json({ error: "Invalid token" }, 404);
	}
	if (row.status && ENDED.has(row.status)) {
		return c.json({ error: "This sponsorship has ended." }, 409);
	}
	return c.json({
		slot: row.slot,
		kind: row.kind ?? null,
		entry: await shownEntry(row.entryId),
		saved: savedDetails(row),
	});
});

export { sponsorshipSetup };
