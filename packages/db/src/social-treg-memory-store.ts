// The admin Socials store in memory, for the API tests: same behaviour as the
// MongoDB one in social-treg.ts, no database.

import {
	DEFAULT_TREG_CONFIG,
	type SocialDispatchRecord,
	type SocialTregStore,
	type TregConfigRecord,
} from "./social-treg.ts";

export interface MemorySocialTregStore extends SocialTregStore {
	readonly audits: {
		action: string;
		actorId: string;
		meta: Record<string, unknown>;
	}[];
	/** The stored config as saved, for tests that look at what was written. */
	peek(): TregConfigRecord | null;
}

function copyConfig(config: TregConfigRecord): TregConfigRecord {
	return { ...config, accounts: config.accounts.map((a) => ({ ...a })) };
}

export function memorySocialTregStore(
	initial?: Partial<TregConfigRecord>
): MemorySocialTregStore {
	let config: TregConfigRecord | null = initial
		? copyConfig({ ...DEFAULT_TREG_CONFIG, accounts: [], ...initial })
		: null;
	const dispatches: SocialDispatchRecord[] = [];
	const audits: MemorySocialTregStore["audits"] = [];
	let seq = 1;

	return {
		audits,
		peek: () => (config ? copyConfig(config) : null),
		getConfig() {
			return Promise.resolve(config ? copyConfig(config) : null);
		},
		saveConfig(next) {
			config = copyConfig(next);
			return Promise.resolve();
		},
		recordDispatch(input) {
			const record: SocialDispatchRecord = {
				id: `dispatch-${seq++}`,
				actorId: input.actorId,
				text: input.text,
				linkUrl: input.linkUrl,
				mediaUrl: input.mediaUrl,
				results: input.results.map((r) => ({ ...r })),
				createdAt: new Date(),
			};
			dispatches.unshift(record);
			return Promise.resolve(record);
		},
		listDispatches(limit = 20) {
			return Promise.resolve(dispatches.slice(0, limit));
		},
		logAudit(actorId, action, meta = {}) {
			audits.push({ actorId, action, meta });
			return Promise.resolve();
		},
	};
}
