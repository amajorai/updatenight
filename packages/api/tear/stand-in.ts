import { Collection } from "@updatenight/db/models/collection.model";
import { Follow } from "@updatenight/db/models/follow.model";
import { FollowDay } from "@updatenight/db/models/follow-day.model";
import { LibraryItem } from "@updatenight/db/models/library-item.model";
import { PostDraft } from "@updatenight/db/models/post-draft.model";
import { PostRevision } from "@updatenight/db/models/post-revision.model";
import { Save } from "@updatenight/db/models/save.model";
import {
	type Doc,
	isRecord,
	matchesFilter,
} from "@updatenight/db/testing/memory-mongo";
import { plugin } from "bun";
import {
	connectMemoryMongo,
	memoryClient,
	tableCalls,
	type UniqueIndex,
} from "./memory-db.ts";

/**
 * Puts the in-memory tables in the place of the database package, for a Tear
 * process. `bun:test` mocks do not exist there, so a Bun plugin answers the
 * import. Import this file first, and the service under test with `await
 * import()` after it.
 */

// The unique indexes come from the real schemas, so a change of an index
// reaches the models. Loading a schema opens no connection.
function uniqueOf(model: { schema: { indexes: () => [object, object][] } }): {
	unique: UniqueIndex[];
} {
	const unique = model.schema
		.indexes()
		.map(([fields, options]) => ({ fields, options: options as Doc }))
		.filter(({ options }) => options.unique)
		.map(({ fields, options }) => indexOf(Object.keys(fields), options));
	return { unique };
}

function indexOf(fields: string[], options: Doc): UniqueIndex {
	const partial = options.partialFilterExpression as Doc | undefined;
	if (partial) {
		return { fields, when: (row) => inPartialIndex(row, partial) };
	}
	// A sparse index holds a row that has at least one of the fields.
	return options.sparse
		? { fields, when: (row) => fields.some((name) => row[name] !== undefined) }
		: { fields };
}

function inPartialIndex(row: Doc, partial: Doc): boolean {
	return Object.entries(partial).every(([field, condition]) =>
		isRecord(condition) && "$type" in condition
			? typeof row[field] === condition.$type
			: matchesFilter(row, { [field]: condition })
	);
}

const models = {
	AuditLog: tableCalls("AuditLog"),
	BuilderProfile: tableCalls("BuilderProfile"),
	Collection: tableCalls("Collection", uniqueOf(Collection)),
	CommunityPost: tableCalls("CommunityPost", {
		defaults: {
			attachments: [],
			createdAt: new Date(0),
			deletedAt: null,
			likedBy: [],
			replyCount: 0,
			status: "published",
			uniqueViewCount: 0,
			viewCount: 0,
		},
	}),
	// The index on dedupKey is made by the service, not by the schema.
	ContentView: tableCalls("ContentView", {
		unique: [{ fields: ["dedupKey"] }],
	}),
	Entry: tableCalls("Entry"),
	Follow: tableCalls("Follow", uniqueOf(Follow)),
	FollowDay: tableCalls("FollowDay", uniqueOf(FollowDay)),
	LibraryItem: tableCalls("LibraryItem", uniqueOf(LibraryItem)),
	News: tableCalls("News"),
	PostDraft: tableCalls("PostDraft", uniqueOf(PostDraft)),
	PostRevision: tableCalls("PostRevision", uniqueOf(PostRevision)),
	PostUpload: tableCalls("PostUpload"),
	Save: tableCalls("Save", uniqueOf(Save)),
	ShowcaseProject: tableCalls("ShowcaseProject"),
	TwoStepAccount: tableCalls("TwoStepAccount"),
	TwoStepPolicy: tableCalls("TwoStepPolicy"),
	TwoStepProof: tableCalls("TwoStepProof"),
	View: tableCalls("View"),
};

const ALERTS_FILE = /[\\/]lib[\\/]alerts[\\/]events\.ts$/;
const GUARDS_FILE = /[\\/]middleware[\\/]guards\.ts$/;

const provide = (exports: Doc) => () => ({
	exports,
	loader: "object" as const,
});

plugin({
	name: "tear-memory-db",
	setup(build) {
		build.module(
			"@updatenight/db",
			provide({
				...models,
				client: memoryClient,
				connectMongo: connectMemoryMongo,
			})
		);
		build.module(
			"@updatenight/db/models/two-step.model",
			provide({
				TwoStepAccount: models.TwoStepAccount,
				TwoStepPolicy: models.TwoStepPolicy,
				TwoStepProof: models.TwoStepProof,
			})
		);
		build.module(
			"@updatenight/db/models/audit-log.model",
			provide({ AuditLog: models.AuditLog })
		);
		build.module(
			"@updatenight/billing",
			provide({ getTier: async () => "free" })
		);
		// Alerts and mail to other people: nothing goes out from a model.
		build.onLoad({ filter: ALERTS_FILE }, () => ({
			contents: `
				const nothing = async () => undefined;
				export const alertReply = nothing;
				export const alertNewPost = nothing;
				export const alertNewFollower = nothing;
				export const fireAlert = () => undefined;
			`,
			loader: "js",
		}));
		// The signed-in user is the one the model puts in the context.
		build.onLoad({ filter: GUARDS_FILE }, () => ({
			contents: `
				const pass = () => (_c, next) => next();
				export const requireUserMiddleware = pass;
				export const requireRoleMiddleware = pass;
			`,
			loader: "js",
		}));
	},
});
