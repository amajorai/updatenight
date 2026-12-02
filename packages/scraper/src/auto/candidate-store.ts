/**
 * Where the trending candidates and their YouTube checks are kept: the
 * TrendingCandidate collection. The step logic sees only this interface,
 * so its tests run on the in-memory store below.
 */
import type {
	CandidateSource,
	TrendingCandidateInput,
} from "./trending-sources.ts";
import type { YoutubeVideo } from "./youtube-rules.ts";

export type CandidateState =
	| "waiting"
	| "qualified"
	| "rejected"
	| "known"
	| "generic";

export interface StoredCandidate {
	channels: number;
	checkedAt?: Date;
	checks: number;
	description?: string;
	firstSeenAt: Date;
	lastError?: string;
	lastSeenAt: Date;
	name: string;
	owner?: string;
	qualifiedAt?: Date;
	query?: string;
	roundupVideos?: number;
	signal: number;
	source: CandidateSource;
	state: CandidateState;
	url: string;
	videos: YoutubeVideo[];
	videosFound: number;
}

export type CandidateUpdate = Partial<
	Pick<
		StoredCandidate,
		| "channels"
		| "checkedAt"
		| "checks"
		| "lastError"
		| "qualifiedAt"
		| "query"
		| "roundupVideos"
		| "state"
		| "videos"
		| "videosFound"
	>
>;

export interface CandidateStore {
	/** The stored videos of every candidate seen since `since`. */
	recentVideos: (
		since: Date
	) => Promise<Array<{ url: string; videos: YoutubeVideo[] }>>;
	/** Waiting candidates first seen before `before` become rejected; answers how many. */
	retire: (before: Date) => Promise<number>;
	save: (
		url: string,
		update: CandidateUpdate,
		unset?: "lastError"
	) => Promise<void>;
	/** Records the candidates seen now: new ones wait, known ones get the newer sighting. */
	seen: (
		candidates: readonly TrendingCandidateInput[],
		now: Date
	) => Promise<void>;
	/** Every waiting candidate, strongest signal first. */
	waiting: () => Promise<StoredCandidate[]>;
}

// biome-ignore lint/suspicious/noExplicitAny: mongoose model loaded lazily
type Model = any;

export function mongoCandidateStore(model: Model): CandidateStore {
	return {
		seen: async (candidates, now) => {
			if (candidates.length === 0) {
				return;
			}
			await model.bulkWrite(
				candidates.map((candidate) => ({
					updateOne: {
						filter: { url: candidate.url },
						update: {
							$set: {
								name: candidate.name,
								source: candidate.source,
								lastSeenAt: now,
								...(candidate.owner ? { owner: candidate.owner } : {}),
								...(candidate.description
									? { description: candidate.description }
									: {}),
							},
							$max: { signal: candidate.signal },
							$setOnInsert: { firstSeenAt: now, state: "waiting" },
						},
						upsert: true,
					},
				})),
				{ ordered: false }
			);
		},
		retire: async (before) => {
			const result = await model.updateMany(
				{ state: "waiting", firstSeenAt: { $lt: before } },
				{ $set: { state: "rejected" } }
			);
			return Number(result?.modifiedCount ?? 0);
		},
		waiting: async () =>
			model.find({ state: "waiting" }).sort({ signal: -1, _id: 1 }).lean(),
		recentVideos: async (since) =>
			model
				.find({ lastSeenAt: { $gte: since }, "videos.0": { $exists: true } })
				.select({ url: 1, videos: 1 })
				.lean(),
		save: async (url, update, unset) => {
			await model.updateOne(
				{ url },
				{ $set: update, ...(unset ? { $unset: { [unset]: "" } } : {}) }
			);
		},
	};
}

/** The same store in memory, for tests and dry runs. */
export function memoryCandidateStore(
	initial: readonly StoredCandidate[] = []
): CandidateStore & { all: () => StoredCandidate[] } {
	const byUrl = new Map(initial.map((item) => [item.url, { ...item }]));
	return {
		all: () => [...byUrl.values()],
		seen: (candidates, now) => {
			for (const candidate of candidates) {
				const known = byUrl.get(candidate.url);
				byUrl.set(candidate.url, {
					channels: 0,
					checks: 0,
					firstSeenAt: now,
					state: "waiting",
					videos: [],
					videosFound: 0,
					...known,
					...candidate,
					lastSeenAt: now,
					signal: Math.max(known?.signal ?? 0, candidate.signal),
				});
			}
			return Promise.resolve();
		},
		retire: (before) => {
			let count = 0;
			for (const item of byUrl.values()) {
				if (item.state === "waiting" && item.firstSeenAt < before) {
					item.state = "rejected";
					count++;
				}
			}
			return Promise.resolve(count);
		},
		recentVideos: (since) =>
			Promise.resolve(
				[...byUrl.values()]
					.filter((item) => item.lastSeenAt >= since && item.videos.length > 0)
					.map((item) => ({ url: item.url, videos: item.videos }))
			),
		waiting: () =>
			Promise.resolve(
				[...byUrl.values()]
					.filter((item) => item.state === "waiting")
					.sort((a, b) => b.signal - a.signal)
			),
		save: (url, update, unset) => {
			const item = byUrl.get(url);
			if (item) {
				Object.assign(item, update);
				if (unset) {
					delete item[unset];
				}
			}
			return Promise.resolve();
		},
	};
}
