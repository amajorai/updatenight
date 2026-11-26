const state = globalThis.__UPDATENIGHT_E2E_STATE__;

function clone(value) {
	return value == null ? value : structuredClone(value);
}

function valueAt(document, path) {
	return path.split(".").reduce((value, key) => value?.[key], document);
}

function matches(document, filter = {}) {
	return Object.entries(filter).every(([key, expected]) => {
		if (key === "$or") return expected.some((part) => matches(document, part));
		if (key === "$and") return expected.every((part) => matches(document, part));

		const actual = valueAt(document, key);
		if (expected && typeof expected === "object" && !Array.isArray(expected)) {
			if ("$in" in expected) {
				const candidates = expected.$in.map(String);
				return Array.isArray(actual)
					? actual.some((value) => candidates.includes(String(value)))
					: candidates.includes(String(actual));
			}
			if ("$ne" in expected) return String(actual) !== String(expected.$ne);
			if ("$exists" in expected) return (actual !== undefined) === expected.$exists;
			if ("$gte" in expected) return new Date(actual) >= new Date(expected.$gte);
		}
		if (Array.isArray(actual) && typeof expected === "string") {
			return actual.includes(expected);
		}
		return String(actual) === String(expected);
	});
}

function applyUpdate(record, update) {
	Object.assign(record, update.$set ?? {});
	for (const [key, value] of Object.entries(update)) {
		if (!key.startsWith("$")) record[key] = value;
	}
	for (const [key, amount] of Object.entries(update.$inc ?? {})) {
		record[key] = (record[key] ?? 0) + amount;
	}
	for (const [key, value] of Object.entries(update.$pull ?? {})) {
		if (!Array.isArray(record[key])) continue;
		const excluded = value && typeof value === "object" && "$in" in value ? value.$in : [value];
		record[key] = record[key].filter((item) => !excluded.includes(item));
	}
}

class FixtureQuery {
	constructor(records, single = false) {
		this.records = records;
		this.single = single;
		this.populateEntry = false;
	}

	sort(order) {
		const [[key, direction]] = Object.entries(order);
		this.records.sort((left, right) => {
			const a = left[key] instanceof Date ? left[key].getTime() : left[key];
			const b = right[key] instanceof Date ? right[key].getTime() : right[key];
			return a < b ? -direction : a > b ? direction : 0;
		});
		return this;
	}

	limit(count) {
		this.records = this.records.slice(0, count);
		return this;
	}

	populate(path) {
		this.populateEntry ||= path === "entryId";
		return this;
	}

	select() {
		return this;
	}

	lean() {
		const populate = (record) => {
			const result = clone(record);
			if (this.populateEntry && typeof result.entryId === "string") {
				result.entryId = clone(state.entries.find((entry) => entry._id === result.entryId) ?? null);
			}
			return result;
		};
		const result = this.single
			? this.records[0] ? populate(this.records[0]) : null
			: this.records.map(populate);
		return Promise.resolve(result);
	}

	then(resolve, reject) {
		return this.lean().then(resolve, reject);
	}
}

function recordsFor(name) {
	return state[name];
}

function query(name, filter, single = false) {
	return new FixtureQuery(recordsFor(name).filter((record) => matches(record, filter)), single);
}

function newDocument(name, data, prefix) {
	const record = {
		...clone(data),
		_id: data._id ?? `${prefix}-${state.idSequence++}`,
		createdAt: data.createdAt ?? new Date(),
	};
	state[name].push(record);
	return record;
}

function aggregate(records, pipeline) {
	let result = [...records];
	for (const stage of pipeline) {
		if (stage.$match) result = result.filter((record) => matches(record, stage.$match));
		if (stage.$group) {
			const groups = new Map();
			for (const record of result) {
				const groupValue = (selector) => {
					if (typeof selector !== "string" || !selector.startsWith("$")) return selector;
					return valueAt(record, selector.slice(1));
				};
				const idSelector = stage.$group._id;
				const id = idSelector && typeof idSelector === "object"
					? Object.fromEntries(Object.entries(idSelector).map(([key, selector]) => [key, groupValue(selector)]))
					: groupValue(idSelector);
				const key = JSON.stringify(id);
				const group = groups.get(key) ?? { _id: id };
				for (const [field, accumulator] of Object.entries(stage.$group)) {
					if (field === "_id" || !accumulator || typeof accumulator !== "object") continue;
					if (accumulator.$sum === 1) group[field] = (group[field] ?? 0) + 1;
				}
				groups.set(key, group);
			}
			result = [...groups.values()];
		}
	}
	return Promise.resolve(clone(result));
}

function mutateById(name, id, update) {
	const record = state[name].find((candidate) => candidate._id === id || candidate.id === id);
	if (record) applyUpdate(record, update);
	return record ?? null;
}

function deleteById(name, id) {
	const record = state[name].find((candidate) => candidate._id === id || candidate.id === id);
	state[name] = state[name].filter((candidate) => candidate !== record);
	return record ?? null;
}

function findOneAndUpdate(name, filter, update, options = {}) {
	let record = state[name].find((candidate) => matches(candidate, filter));
	const updatedExisting = Boolean(record);
	if (!record && options.upsert) {
		const base = Object.fromEntries(Object.entries(filter).filter(([, value]) => !value || typeof value !== "object"));
		record = newDocument(name, { ...base, ...(update.$setOnInsert ?? {}) }, name.replace(/s$/, ""));
	}
	if (record) applyUpdate(record, update);
	return Promise.resolve(options.includeResultMetadata
		? { lastErrorObject: { updatedExisting }, value: clone(record) }
		: clone(record));
}

export async function connectMongo() {}

export const Entry = {
	find: (filter = {}) => query("entries", filter),
	findOne: (filter = {}) => query("entries", filter, true),
	findById: (id) => query("entries", { _id: id }, true),
	findByIdAndUpdate: async (id, update) => clone(mutateById("entries", id, update)),
	findByIdAndDelete: async (id) => clone(deleteById("entries", id)),
	create: async (data) => clone(newDocument("entries", data, "fixture-entry")),
	deleteMany: async (filter) => {
		const before = state.entries.length;
		state.entries = state.entries.filter((record) => !matches(record, filter));
		return { deletedCount: before - state.entries.length };
	},
	countDocuments: async (filter = {}) => state.entries.filter((record) => matches(record, filter)).length,
	aggregate: (pipeline) => aggregate(state.entries, pipeline),
};

export const News = {
	find: (filter = {}) => query("news", filter),
	create: async (data) => clone(newDocument("news", data, "fixture-news")),
	findByIdAndUpdate: async (id, update) => clone(mutateById("news", id, update)),
	findByIdAndDelete: async (id) => clone(deleteById("news", id)),
	deleteMany: async (filter) => {
		const before = state.news.length;
		state.news = state.news.filter((record) => !matches(record, filter));
		return { deletedCount: before - state.news.length };
	},
	updateMany: async (filter, update) => {
		for (const record of state.news.filter((item) => matches(item, filter))) applyUpdate(record, update);
	},
	countDocuments: async (filter = {}) => state.news.filter((record) => matches(record, filter)).length,
	aggregate: (pipeline) => aggregate(state.news, pipeline),
};

export const Brand = {
	find: (filter = {}) => query("brands", filter),
	findOne: (filter = {}) => query("brands", filter, true),
	findById: (id) => query("brands", { _id: id }, true),
	create: async (data) => clone(newDocument("brands", data, "fixture-brand")),
	findByIdAndUpdate: async (id, update) => clone(mutateById("brands", id, update)),
	findByIdAndDelete: async (id) => clone(deleteById("brands", id)),
	countDocuments: async (filter = {}) => state.brands.filter((record) => matches(record, filter)).length,
	aggregate: (pipeline) => aggregate(state.brands, pipeline),
};

export const Save = {
	find: (filter = {}) => query("saves", filter),
	findOne: (filter = {}) => query("saves", filter, true),
	create: async (data) => clone(newDocument("saves", data, "fixture-save")),
	countDocuments: async (filter = {}) => state.saves.filter((record) => matches(record, filter)).length,
	findByIdAndDelete: async (id) => clone(deleteById("saves", id)),
	findOneAndDelete: async (filter) => {
		const record = state.saves.find((candidate) => matches(candidate, filter));
		if (record) state.saves = state.saves.filter((candidate) => candidate !== record);
		return clone(record ?? null);
	},
	findOneAndUpdate: async (filter, update) => {
		const record = state.saves.find((candidate) => matches(candidate, filter));
		if (record) applyUpdate(record, update);
		return clone(record ?? null);
	},
	updateMany: async (filter, update) => {
		for (const record of state.saves.filter((item) => matches(item, filter))) applyUpdate(record, update);
	},
	deleteMany: async (filter) => {
		const before = state.saves.length;
		state.saves = state.saves.filter((record) => !matches(record, filter));
		return { deletedCount: before - state.saves.length };
	},
};

export const Collection = {
	find: (filter = {}) => query("collections", filter),
	create: async (data) => clone(newDocument("collections", data, "fixture-collection")),
	findOneAndDelete: async (filter) => {
		const record = state.collections.find((candidate) => matches(candidate, filter));
		if (record) state.collections = state.collections.filter((candidate) => candidate !== record);
		return clone(record ?? null);
	},
};

export const Subscription = {
	findOne: (filter = {}) => query("subscriptions", filter, true),
	countDocuments: async (filter = {}) => state.subscriptions.filter((record) => matches(record, filter)).length,
};

export const View = {
	findOne: (filter = {}) => query("views", filter, true),
	create: async (data) => clone(newDocument("views", data, "fixture-view")),
	aggregate: (pipeline) => aggregate(state.views, pipeline),
};

export const UpdateRequest = {
	find: (filter = {}) => query("updateRequests", filter),
	findByIdAndUpdate: async (id, update) => clone(mutateById("updateRequests", id, update)),
	aggregate: (pipeline) => aggregate(state.updateRequests, pipeline),
};

export const ToolRequest = {
	find: (filter = {}) => query("toolRequests", filter),
	create: async (data) => clone(newDocument("toolRequests", data, "fixture-request")),
	findByIdAndUpdate: async (id, update) => clone(mutateById("toolRequests", id, update)),
};

export const Sponsorship = {
	find: (filter = {}) => query("sponsorships", filter),
	findByIdAndUpdate: async (id, update) => clone(mutateById("sponsorships", id, update)),
	deleteMany: async (filter) => {
		const before = state.sponsorships.length;
		state.sponsorships = state.sponsorships.filter((record) => !matches(record, filter));
		return { deletedCount: before - state.sponsorships.length };
	},
};

export const RawSource = {
	find: (filter = {}) => query("rawSources", filter),
	findOne: (filter = {}) => query("rawSources", filter, true),
	findOneAndUpdate: (filter, update, options) => findOneAndUpdate("rawSources", filter, update, options),
	updateOne: async (filter, update) => {
		const record = state.rawSources.find((candidate) => matches(candidate, filter));
		if (record) applyUpdate(record, update);
		return { matchedCount: Number(Boolean(record)), modifiedCount: Number(Boolean(record)) };
	},
	deleteMany: async (filter) => {
		const before = state.rawSources.length;
		state.rawSources = state.rawSources.filter((record) => !matches(record, filter));
		return { deletedCount: before - state.rawSources.length };
	},
	countDocuments: async (filter = {}) => state.rawSources.filter((record) => matches(record, filter)).length,
	aggregate: (pipeline) => aggregate(state.rawSources, pipeline),
};

export const ScrapeJob = {
	find: (filter = {}) => query("scrapeJobs", filter),
	findById: (id) => query("scrapeJobs", { _id: id }, true),
	create: async (data) => clone(newDocument("scrapeJobs", data, "fixture-job")),
	findByIdAndUpdate: async (id, update) => clone(mutateById("scrapeJobs", id, update)),
};

export const Candidate = {
	countDocuments: async (filter = {}) => state.candidates.filter((record) => matches(record, filter)).length,
	aggregate: (pipeline) => aggregate(state.candidates, pipeline),
};

export const AuditLog = {
	create: async (data) => clone(newDocument("auditLogs", data, "fixture-audit")),
};

export const client = {
	db: () => ({
		collection: (name) => ({
			findOne: async (filter) => {
				const records = state.mongoCollections[name] ?? [];
				return clone(records.find((record) => matches(record, filter)) ?? null);
			},
		}),
	}),
};
