import { z } from "zod";
import { admitShareEvent } from "./public-writes.ts";

/**
 * Share counts. A share button press sends `{ kind, slug, network }`; the
 * count of that listing goes up by one. Nothing about the visitor is stored:
 * no user id, no address, no time per share. The only trace of a visitor is
 * the hashed rate limit bucket of the public writes, which expires after two
 * hours.
 */

/** The listings whose shares are counted, as the web app names them. */
export const SHARE_EVENT_KINDS = [
	"tool",
	"skill",
	"mcp",
	"library",
	"publisher",
] as const;

export type ShareEventKind = (typeof SHARE_EVENT_KINDS)[number];

/** The networks of the share menu, the copied link and the phone's share sheet. */
export const SHARE_EVENT_NETWORKS = [
	"x",
	"linkedin",
	"reddit",
	"hackernews",
	"facebook",
	"bluesky",
	"threads",
	"whatsapp",
	"telegram",
	"email",
	"copy",
	"native",
] as const;

export type ShareEventNetwork = (typeof SHARE_EVENT_NETWORKS)[number];

const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,199}$/i;

export const shareSlugSchema = z.string().regex(SLUG_PATTERN);

export const shareEventInput = z
	.object({
		kind: z.enum(SHARE_EVENT_KINDS),
		slug: shareSlugSchema,
		network: z.enum(SHARE_EVENT_NETWORKS),
	})
	.strict();

export type ShareEventInput = z.infer<typeof shareEventInput>;

/** Web kind to the catalog kind of the entry. A publisher is a brand. */
export const SHARE_ENTRY_KINDS = {
	tool: "tool",
	skill: "skill",
	mcp: "mcp",
	library: "component-library",
} as const satisfies Record<Exclude<ShareEventKind, "publisher">, string>;

/** What a count belongs to. */
export interface ShareTarget {
	brandId: string | null;
	targetId: string;
	targetKind:
		| (typeof SHARE_ENTRY_KINDS)[keyof typeof SHARE_ENTRY_KINDS]
		| "brand";
}

export interface ShareCountDoc {
	_id: string;
	brandId: string | null;
	networks?: Partial<Record<ShareEventNetwork, number>>;
	targetId: string;
	targetKind: ShareTarget["targetKind"];
	total: number;
	updatedAt: Date;
}

/** The key of one listing's count document. */
export function shareCountId(
	target: Pick<ShareTarget, "targetId" | "targetKind">
) {
	return `${target.targetKind}:${target.targetId}`;
}

/**
 * The upsert for one share: the total and the network's count go up by one,
 * and the listing's ids are kept so a publisher can read its counts. This is
 * the whole write; it carries nothing about the visitor.
 */
export function shareCountUpdate(
	target: ShareTarget,
	network: ShareEventNetwork,
	now: Date
) {
	return {
		filter: { _id: shareCountId(target) },
		update: {
			$inc: { total: 1, [`networks.${network}`]: 1 },
			$set: {
				targetKind: target.targetKind,
				targetId: target.targetId,
				brandId: target.brandId,
				updatedAt: now,
			},
		},
	};
}

/** An http(s) address that may go into a public card, or nothing. */
export function publicImageUrl(value: unknown): string | undefined {
	if (typeof value !== "string" || value.length > 2048) {
		return;
	}
	try {
		const url = new URL(value);
		return url.protocol === "https:" ? url.toString() : undefined;
	} catch {
		return;
	}
}

let indexes: Promise<unknown> | undefined;

async function shareCounts() {
	const { connectMongo } = await import("@updatenight/db");
	const mongo = await connectMongo();
	const collection = mongo.connection
		.getClient()
		.db()
		.collection<ShareCountDoc>("share_counts");
	indexes ??= collection.createIndex({ brandId: 1 }).catch((error) => {
		indexes = undefined;
		throw error;
	});
	await indexes;
	return collection;
}

/** The published listing a share is for, or null when there is none. */
export async function findShareTarget(
	kind: ShareEventKind,
	slug: string
): Promise<ShareTarget | null> {
	const { Brand, Entry } = await import("@updatenight/db");
	if (kind === "publisher") {
		const brand = (await Brand.findOne({ slug }).select("_id").lean()) as {
			_id: unknown;
		} | null;
		return brand
			? {
					targetKind: "brand",
					targetId: String(brand._id),
					brandId: String(brand._id),
				}
			: null;
	}
	const entry = (await Entry.findOne({
		kind: SHARE_ENTRY_KINDS[kind],
		slug,
		status: "published",
	})
		.select("_id brandId")
		.lean()) as { _id: unknown; brandId?: unknown } | null;
	return entry
		? {
				targetKind: SHARE_ENTRY_KINDS[kind],
				targetId: String(entry._id),
				brandId: entry.brandId ? String(entry.brandId) : null,
			}
		: null;
}

/**
 * Counts one share. False when the listing does not exist or is not
 * published (nothing is written, no budget is used). Throws
 * PublicWriteLimitError when the visitor or the day is over budget.
 */
export async function recordShareEvent(
	input: ShareEventInput,
	identity: string,
	now: Date = new Date()
): Promise<boolean> {
	const body = shareEventInput.parse(input);
	const target = await findShareTarget(body.kind, body.slug);
	if (!target) {
		return false;
	}
	await admitShareEvent(identity);
	const { filter, update } = shareCountUpdate(target, body.network, now);
	await (await shareCounts()).updateOne(filter, update, { upsert: true });
	return true;
}

export interface PublisherShareCounts {
	entries: { kind: string; name: string; slug: string; total: number }[];
	publisher: number;
	total: number;
}

/** Share counts of one publisher page and its entries, most shared first. */
export async function publisherShareCounts(
	brandId: string
): Promise<PublisherShareCounts> {
	const { Entry } = await import("@updatenight/db");
	const rows = await (await shareCounts())
		.find({ brandId })
		.project<Pick<ShareCountDoc, "targetId" | "targetKind" | "total">>({
			targetId: 1,
			targetKind: 1,
			total: 1,
		})
		.limit(500)
		.toArray();
	const publisher = rows
		.filter((row) => row.targetKind === "brand")
		.reduce((sum, row) => sum + row.total, 0);
	const entryRows = rows.filter((row) => row.targetKind !== "brand");
	const entries = (await Entry.find({
		_id: { $in: entryRows.map((row) => row.targetId) },
		status: "published",
	})
		.select("_id kind slug name")
		.lean()) as unknown as {
		_id: unknown;
		kind: string;
		name: string;
		slug: string;
	}[];
	const byId = new Map(entries.map((entry) => [String(entry._id), entry]));
	const listed = entryRows
		.map((row) => {
			const entry = byId.get(row.targetId);
			return entry
				? {
						kind: entry.kind,
						name: entry.name,
						slug: entry.slug,
						total: row.total,
					}
				: null;
		})
		.filter((row) => row !== null)
		.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
	return {
		entries: listed,
		publisher,
		total: publisher + listed.reduce((sum, row) => sum + row.total, 0),
	};
}

export interface ShareCard {
	kind: ShareEventKind;
	logo?: string;
	name: string;
	/** Real saves of the entry. Not given for publishers. */
	saves?: number;
	slug: string;
	tagline: string;
}

/**
 * The public fields of a listing for badges, embed cards and oEmbed: name,
 * tagline, logo and the number of saves. No owner, no user, no private field.
 */
export async function findShareCard(
	kind: ShareEventKind,
	slug: string
): Promise<ShareCard | null> {
	const { Brand, Entry, Save } = await import("@updatenight/db");
	if (kind === "publisher") {
		const brand = (await Brand.findOne({ slug })
			.select("name slug description logo")
			.lean()) as {
			description?: string;
			logo?: string;
			name: string;
			slug: string;
		} | null;
		return brand
			? {
					kind,
					slug: brand.slug,
					name: brand.name,
					tagline: brand.description ?? "",
					logo: publicImageUrl(brand.logo),
				}
			: null;
	}
	const entry = (await Entry.findOne({
		kind: SHARE_ENTRY_KINDS[kind],
		slug,
		status: "published",
	})
		.select("_id name slug tagline brandId")
		.lean()) as {
		_id: unknown;
		brandId?: unknown;
		name: string;
		slug: string;
		tagline?: string;
	} | null;
	if (!entry) {
		return null;
	}
	const brandLogo = async () => {
		if (!entry.brandId) {
			return null;
		}
		const brand = (await Brand.findById(entry.brandId)
			.select("logo")
			.lean()) as { logo?: string } | null;
		return brand?.logo ?? null;
	};
	const [logo, saves] = await Promise.all([
		brandLogo(),
		Save.countDocuments({ entryId: entry._id }).exec(),
	]);
	return {
		kind,
		slug: entry.slug,
		name: entry.name,
		tagline: entry.tagline ?? "",
		logo: publicImageUrl(logo),
		saves,
	};
}
