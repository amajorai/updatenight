import { randomUUID } from "node:crypto";
import type { SecurityAdvisoryRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { connectedDb } from "../connected-db.ts";
import type { FeedAdvisory } from "./github-advisories.ts";
import {
	advisoryMatchUrls,
	entriesByKey,
	entriesOf,
	entryKeysOf,
	type KeyedEntry,
} from "./match.ts";

const STATE_KEY = "github-advisories";
/** Longer than any run takes; a server that died gives way after it. */
const LEASE_MS = 30 * 60 * 1000;
/** Advisories matched at once, and how many such rounds a run makes. */
const MATCH_BATCH = 200;
const MATCH_ROUNDS = 20;

export interface FeedLease {
	/** Null before the first page was ever stored. */
	cursor: Date | null;
	id: string;
}

export interface ExploitedList {
	etag: string | null;
	ids: string[];
}

export interface SecurityFeedStore {
	/** Takes the run. Null when it is not due or another server has it. */
	claim(now: Date): Promise<FeedLease | null>;
	/** The list of the last answer, for a source that has not changed. */
	exploitedList(): Promise<ExploitedList>;
	/** Sets and takes back the mark, so it follows the list. */
	markExploited(cveIds: readonly string[]): Promise<void>;
	/** Links advisories not looked at since `since` to directory entries. */
	matchEntries(since: Date): Promise<void>;
	release(
		leaseId: string,
		end: { nextAt: Date; outcome: string }
	): Promise<void>;
	saveAdvisories(advisories: readonly FeedAdvisory[]): Promise<void>;
	/** False when the lease went to another server. */
	saveCursor(leaseId: string, cursor: Date): Promise<boolean>;
	saveExploitedList(leaseId: string, list: ExploitedList): Promise<void>;
}

/** The database, with the unique indexes the job counts on in place. */
async function feedDb() {
	const db = await connectedDb();
	await Promise.all([db.SecurityAdvisory.init(), db.SecurityFeedState.init()]);
	return db;
}

interface MatchRow {
	_id: SecurityAdvisoryRecord["_id"];
	matchUrls: string[];
}

export const securityFeedStore: SecurityFeedStore = {
	async claim(now) {
		const { SecurityFeedState } = await feedDb();
		try {
			await SecurityFeedState.updateOne(
				{ key: STATE_KEY },
				{ $setOnInsert: { leaseUntil: new Date(0), nextAt: new Date(0) } },
				{ upsert: true }
			);
		} catch (error) {
			// Two servers made the record at the same time: one is there.
			if (!isDuplicateKeyError(error)) {
				throw error;
			}
		}
		const id = randomUUID();
		const state = await SecurityFeedState.findOneAndUpdate(
			{ key: STATE_KEY, leaseUntil: { $lte: now }, nextAt: { $lte: now } },
			{
				$set: {
					lastRunAt: now,
					leaseId: id,
					leaseUntil: new Date(now.getTime() + LEASE_MS),
				},
			},
			{ returnDocument: "after" }
		).lean<{ cursor?: Date | null } | null>();
		return state ? { cursor: state.cursor ?? null, id } : null;
	},

	async exploitedList() {
		const { SecurityFeedState } = await feedDb();
		const state = await SecurityFeedState.findOne({ key: STATE_KEY })
			.select("exploitedEtag exploitedIds")
			.lean<{
				exploitedEtag?: string | null;
				exploitedIds?: string[];
			} | null>();
		const ids = state?.exploitedIds ?? [];
		return {
			etag: ids.length > 0 ? (state?.exploitedEtag ?? null) : null,
			ids,
		};
	},

	async markExploited(cveIds) {
		const { SecurityAdvisory } = await feedDb();
		await SecurityAdvisory.updateMany(
			{ cveId: { $in: cveIds }, exploited: { $ne: true } },
			{ $set: { exploited: true } }
		);
		await SecurityAdvisory.updateMany(
			{ cveId: { $nin: cveIds }, exploited: true },
			{ $set: { exploited: false } }
		);
	},

	async matchEntries(since) {
		const { Entry, SecurityAdvisory } = await feedDb();
		for (let round = 0; round < MATCH_ROUNDS; round += 1) {
			// New and changed advisories have no date yet and come first. The
			// others follow, so entries added or taken down later count too.
			const rows = await SecurityAdvisory.find({
				$or: [{ matchedAt: null }, { matchedAt: { $lt: since } }],
				"matchUrls.0": { $exists: true },
			})
				.sort({ matchedAt: 1 })
				.limit(MATCH_BATCH)
				.select("matchUrls")
				.lean<MatchRow[]>();
			if (rows.length === 0) {
				return;
			}
			const keys = new Set(
				rows.flatMap(({ matchUrls }) => matchUrls.flatMap(entryKeysOf))
			);
			const entries = await Entry.find({
				dedupeKeys: { $in: [...keys] },
				status: "published",
			})
				.select("dedupeKeys kind name slug")
				.lean<KeyedEntry[]>();
			const byKey = entriesByKey(entries);
			await SecurityAdvisory.bulkWrite(
				rows.map(({ _id, matchUrls }) => ({
					updateOne: {
						filter: { _id },
						update: {
							$set: { entries: entriesOf(matchUrls, byKey), matchedAt: since },
						},
					},
				})),
				{ ordered: false }
			);
		}
	},

	async release(leaseId, { nextAt, outcome }) {
		const { SecurityFeedState } = await feedDb();
		await SecurityFeedState.updateOne(
			{ key: STATE_KEY, leaseId },
			{ $set: { lastOutcome: outcome, leaseUntil: new Date(0), nextAt } }
		);
	},

	async saveAdvisories(advisories) {
		if (advisories.length === 0) {
			return;
		}
		const { SecurityAdvisory } = await feedDb();
		await SecurityAdvisory.bulkWrite(
			advisories.map(({ ghsaId, ...fields }) => {
				const matchUrls = advisoryMatchUrls(fields);
				return {
					updateOne: {
						filter: { ghsaId },
						update: {
							$set: {
								...fields,
								ecosystems: [
									...new Set(fields.packages.map((item) => item.ecosystem)),
								],
								matchUrls,
								matchedAt: null,
								// Nothing left to look for, so no old match may stay.
								...(matchUrls.length === 0 ? { entries: [] } : {}),
							},
							$setOnInsert: { exploited: false },
						},
						upsert: true,
					},
				};
			}),
			{ ordered: false }
		);
	},

	async saveCursor(leaseId, cursor) {
		const { SecurityFeedState } = await feedDb();
		const result = await SecurityFeedState.updateOne(
			{ key: STATE_KEY, leaseId },
			{ $set: { cursor } }
		);
		return result.matchedCount === 1;
	},

	async saveExploitedList(leaseId, { etag, ids }) {
		const { SecurityFeedState } = await feedDb();
		await SecurityFeedState.updateOne(
			{ key: STATE_KEY, leaseId },
			{ $set: { exploitedEtag: etag, exploitedIds: ids } }
		);
	},
};
