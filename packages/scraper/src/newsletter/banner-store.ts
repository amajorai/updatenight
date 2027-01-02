/**
 * The banners of the issues in the database. Every write names what was read
 * before, so a banner is never laid over a newer one, over other words, or
 * over the one of an issue that is going out or went out.
 */
import { Brand, Entry, NewsletterIssue } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	IssueBanner,
	IssueContent,
	IssueStatus,
	NewsletterKind,
} from "@updatenight/types/newsletter";
import { ARCHIVE_KINDS } from "@updatenight/types/newsletter";
import { githubRepoOf } from "../bulk/content.ts";
import { githubAvatar } from "./banner-choice.ts";

/** A banner with what only the server needs to know about it. */
export interface StoredBanner extends IssueBanner {
	madeAt: Date;
	/** Which drawing of the issue it is: 0 for the first. */
	take: number;
}

/** An issue as its banner is made from it. */
export interface BannerRow {
	banner: StoredBanner | null;
	content: IssueContent;
	id: string;
	kind: NewsletterKind;
	periodKey: string;
	slug: string;
	status: IssueStatus;
	updatedAt?: Date;
}

export interface WaitingQuery {
	/** Leaves out the issues due before this day. */
	dueFrom?: Date;
	limit?: number;
	statuses: readonly IssueStatus[];
}

export interface BannerStore {
	find: (issueId: string) => Promise<BannerRow | null>;
	/** The addresses of the logo of each entry, best first. */
	logos: (entryIds: readonly string[]) => Promise<Map<string, string[]>>;
	/** False when the issue changed since `row` was read. */
	save: (row: BannerRow, banner: StoredBanner) => Promise<boolean>;
	/** The issues that have no banner yet, newest first. */
	waiting: (query: WaitingQuery) => Promise<string[]>;
}

interface EntryRow {
	_id: unknown;
	brandId?: unknown;
	logo?: string;
	repoUrl?: string;
}

async function brandLogos(ids: unknown[]): Promise<Map<string, string>> {
	if (ids.length === 0) {
		return new Map();
	}
	const rows = await Brand.find({ _id: { $in: ids } })
		.select("logo")
		.lean<{ _id: unknown; logo?: string }[]>();
	return new Map(
		rows.flatMap((row) => (row.logo ? [[String(row._id), row.logo]] : []))
	);
}

/** What a banner write must find unchanged. */
function unchanged(row: BannerRow): Record<string, unknown> {
	return {
		_id: row.id,
		status: row.status,
		"banner.url": row.banner ? row.banner.url : { $exists: false },
		// The words of a draft can still change. Those of a sent issue cannot,
		// while every open and click moves the time of its last write.
		...(row.status === "draft" && row.updatedAt
			? { updatedAt: row.updatedAt }
			: {}),
	};
}

export const mongoBannerStore: BannerStore = {
	async find(issueId) {
		if (!isObjectId(issueId)) {
			return null;
		}
		const row = await NewsletterIssue.findById(issueId)
			.select("kind periodKey slug status content banner updatedAt")
			.lean<
				| (Omit<BannerRow, "banner" | "id"> & {
						_id: unknown;
						banner?: StoredBanner | null;
				  })
				| null
			>();
		if (!row) {
			return null;
		}
		const { _id, banner, ...rest } = row;
		return { ...rest, banner: banner ?? null, id: String(_id) };
	},
	async logos(entryIds) {
		const ids = entryIds.filter(isObjectId);
		if (ids.length === 0) {
			return new Map();
		}
		const entries = await Entry.find({ _id: { $in: ids } })
			.select("brandId logo repoUrl")
			.lean<EntryRow[]>();
		const ofBrand = await brandLogos(
			entries.flatMap((entry) => (entry.brandId ? [entry.brandId] : []))
		);
		return new Map(
			entries.map((entry) => {
				const owner = githubRepoOf(entry.repoUrl ?? "")?.owner;
				return [
					String(entry._id),
					[
						ofBrand.get(String(entry.brandId)),
						entry.logo,
						owner ? githubAvatar(owner) : undefined,
					].filter((url) => url !== undefined),
				];
			})
		);
	},
	async save(row, banner) {
		const result = await NewsletterIssue.updateOne(
			unchanged(row),
			{ $set: { banner } },
			// The time of the last write is when the words were last written: the
			// tick and the next "Make again" read it.
			{ timestamps: false }
		);
		return result.matchedCount > 0;
	},
	async waiting({ dueFrom, limit, statuses }) {
		const rows = await NewsletterIssue.find({
			banner: { $exists: false },
			kind: { $in: ARCHIVE_KINDS },
			status: { $in: statuses },
			...(dueFrom ? { scheduledAt: { $gte: dueFrom } } : {}),
		})
			.sort({ scheduledAt: -1, _id: -1 })
			.limit(limit ?? 0)
			.select("_id")
			.lean<{ _id: unknown }[]>();
		return rows.map((row) => String(row._id));
	},
};
