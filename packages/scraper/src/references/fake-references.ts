/**
 * In-memory posts, projects, jobs and queue for the reference import tests,
 * on top of the fake store of the bulk stages. Tests only.
 */
import {
	type Doc,
	FakeCollection,
	type FakeDepsOptions,
	FakeJobs,
	FIXED_NOW,
	fakeDeps,
	getPath,
	matches,
	promptItems,
	type UpdateSpec,
} from "../bulk/fake-store.ts";
import type { ReferenceSettings } from "./config.ts";

const URL_LINE_RE = /^URL: (\S+)/;
const HOUR_MS = 60 * 60 * 1000;

function sortValue(value: unknown): number | string {
	return value instanceof Date ? value.getTime() : String(value);
}

const RANGES: Record<string, (a: unknown, b: unknown) => boolean> = {
	$gt: (a, b) => sortValue(a) > sortValue(b),
	$gte: (a, b) => sortValue(a) >= sortValue(b),
	$lt: (a, b) => sortValue(a) < sortValue(b),
	$nin: (a, b) => !(b as unknown[]).includes(a),
};

/** `matches` of the fake store, and one range operator per field. */
function inRange(doc: Doc, filter: Doc): boolean {
	return Object.entries(filter).every(([key, condition]) => {
		if (key === "$and") {
			return (condition as Doc[]).every((sub) => inRange(doc, sub));
		}
		if (key === "$or") {
			return (condition as Doc[]).some((sub) => inRange(doc, sub));
		}
		const [op, operand] = Object.entries(condition ?? {})[0] ?? [];
		const range = op ? RANGES[op] : undefined;
		return range
			? range(getPath(doc, key), operand)
			: matches(doc, { [key]: condition });
	});
}

/** Posts or projects, with the range filters the import reads them with. */
class FakeRecords extends FakeCollection {
	override find(filter: Doc = {}) {
		const found = new FakeCollection("found");
		for (const doc of this.docs) {
			if (inRange(doc, filter)) {
				found.seed(doc);
			}
		}
		return found.find();
	}
}

function setDotted(doc: Doc, path: string, value: unknown): void {
	const dot = path.indexOf(".");
	if (dot < 0) {
		doc[path] = value;
		return;
	}
	const field = path.slice(0, dot);
	doc[field] = { ...(doc[field] as Doc), [path.slice(dot + 1)]: value };
}

/** Jobs with the filters and dotted updates of a run. */
class FakeRunJobs extends FakeJobs {
	private apply(doc: Doc, update: UpdateSpec): void {
		for (const [path, value] of Object.entries(update.$set ?? {})) {
			setDotted(doc, path, value);
		}
		for (const path of Object.keys(update.$unset ?? {})) {
			Reflect.deleteProperty(doc, path);
		}
		for (const [path, value] of Object.entries(update.$push ?? {})) {
			doc[path] = [...((doc[path] as unknown[]) ?? []), value];
		}
	}

	override updateOne(filter: { _id: string }, update: UpdateSpec) {
		const doc = this.docs.get(filter._id);
		if (doc) {
			this.apply(doc, update);
		}
		return Promise.resolve({ matchedCount: doc ? 1 : 0 });
	}

	updateMany(filter: Doc, update: UpdateSpec) {
		for (const doc of this.docs.values()) {
			if (inRange(doc, filter)) {
				this.apply(doc, update);
			}
		}
		return Promise.resolve();
	}

	findOne(filter: Doc) {
		const query = {
			lean: () =>
				Promise.resolve(this.all().find((doc) => inRange(doc, filter)) ?? null),
			select: () => query,
			sort: () => query,
		};
		return query;
	}
}

export function hoursAgo(hours: number): Date {
	return new Date(FIXED_NOW.getTime() - hours * HOUR_MS);
}

/** What the extract stage answers for the page of a tool. */
function toolAnswer(url: string): Doc {
	const name = new URL(url).hostname.split(".")[0] ?? "tool";
	return {
		verdict: "entry",
		kind: "tool",
		name,
		tagline: "Deploy previews for every pull request",
		description: `${name} builds a preview deployment for each pull request.`,
		homepageUrl: url,
		pricing: "freemium",
		categories: ["devops", "Developer Tools"],
		tags: ["Preview Deploys"],
		confidence: 0.9,
	};
}

/** Every link is a tool, unless `triage` says something else for it. */
export function answerWith(triage: Record<string, Doc> = {}) {
	return (prompt: string) => {
		const items = promptItems(prompt);
		if (items.length === 0) {
			return toolAnswer(URL_LINE_RE.exec(prompt)?.[1] ?? "");
		}
		return {
			items: items.map(({ id, url }) => ({
				id,
				...(triage[url] ?? { type: "catalog", kind: "tool" }),
			})),
		};
	};
}

export function fakeReferences(
	options: FakeDepsOptions & { settings?: Partial<ReferenceSettings> } = {}
) {
	const fake = fakeDeps({
		answer: options.answer ?? answerWith(),
		content: options.content,
	});
	const posts = new FakeRecords("post");
	const projects = new FakeRecords("project");
	const jobs = new FakeRunJobs();
	fake.deps.models.ScrapeJob = jobs;
	Object.assign(fake.RawSource, {
		deleteOne: (filter: Doc) => {
			const { docs } = fake.RawSource;
			const index = docs.findIndex((doc) => matches(doc, filter));
			if (index >= 0) {
				docs.splice(index, 1);
			}
			return Promise.resolve();
		},
	});
	return {
		...fake,
		deps: {
			pipeline: fake.deps,
			settings: {
				enabled: true,
				intervalHours: 4,
				limit: 20,
				...options.settings,
			},
			sources: { posts, projects },
		},
		jobs,
		posts,
		projects,
		/** A post anyone can open, one hour old. */
		publicPost: (body: string, fields: Doc = {}) =>
			posts.seed({
				authorId: "person1",
				body,
				createdAt: hoursAgo(1),
				deletedAt: null,
				ownerPublic: true,
				status: "published",
				...fields,
			}),
	};
}
