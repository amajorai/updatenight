import {
	CATALOG_ENTRY_KINDS,
	COMPONENT_DEMO_IDS,
	COMPONENT_SOURCES,
	COVER_SOURCES,
	GITHUB_WATCH_STATUSES,
} from "@updatenight/types/entry";
import { NEWS_MEDIA_KINDS } from "@updatenight/types/news";
import mongoose from "mongoose";
import { addEntryDedupeHooks } from "./entry-dedupe-hooks.ts";

const { Schema } = mongoose;

const componentPreviewSchema = new Schema(
	{
		type: {
			type: String,
			enum: ["demo", "image", "video"],
			required: true,
		},
		demoId: {
			type: String,
			enum: COMPONENT_DEMO_IDS,
		},
		url: { type: String },
		// Hex fill around a captured demo photo (see ComponentPreview).
		background: { type: String },
	},
	{ _id: false }
);

const githubWatchSchema = new Schema(
	{
		owner: { type: String, required: true },
		repo: { type: String, required: true },
		headSha: { type: String },
		defaultBranch: { type: String },
		checkedAt: { type: Date },
		// When headSha last changed between two checks.
		changedAt: { type: Date },
		status: { type: String, enum: GITHUB_WATCH_STATUSES },
		error: { type: String },
		// Stars on GitHub and when they were last read (github-stars job).
		stars: { type: Number },
		starsCheckedAt: { type: Date },
		// When the repository last received a push, read with the stars.
		pushedAt: { type: Date },
	},
	{ _id: false }
);

const entrySchema = new Schema(
	{
		kind: {
			type: String,
			enum: CATALOG_ENTRY_KINDS,
			required: true,
		},
		slug: { type: String, required: true },
		name: { type: String, required: true },
		tagline: { type: String, default: "" },
		description: { type: String, default: "" },
		homepageUrl: { type: String, required: true },
		repoUrl: { type: String },
		docsUrl: { type: String },
		installSnippet: { type: String },
		categories: { type: [String], default: [] },
		tags: { type: [String], default: [] },
		pricing: {
			type: String,
			enum: ["free", "freemium", "paid", "open-source", "unknown"],
			default: "unknown",
		},
		pricingNotes: { type: String },
		discountCode: { type: String },
		discountValue: { type: String },
		screenshots: { type: [String], default: [] },
		ogImage: { type: String },
		// Every picture and video of the entry's website and README, in the
		// shape a news story keeps them (images are our own copies, videos and
		// embeds play from the source), and when they were last read.
		media: {
			type: [
				{
					_id: false,
					kind: { type: String, enum: NEWS_MEDIA_KINDS, required: true },
					url: { type: String, required: true },
					poster: { type: String },
					width: { type: Number },
					height: { type: Number },
					alt: { type: String },
				},
			],
			default: undefined,
		},
		mediaCheckedAt: { type: Date },
		// The entry's own logo (an https image URL), for an entry whose maker
		// has no logo and that has no GitHub owner to show. A component takes
		// its library's logo when it has none (see the component sync).
		logo: { type: String },
		// Where the cover (ogImage and the first screenshot) came from, and
		// when the covers stage last checked it. Old documents have neither.
		coverSource: { type: String, enum: COVER_SOURCES },
		coverCheckedAt: { type: Date },
		// When the image backfill last looked for a missing cover or screenshot.
		imagesCheckedAt: { type: Date },
		body: {
			overview: { type: String },
			useCases: { type: String },
			keyFeatures: { type: [String], default: [] },
			limitations: { type: String },
			gettingStarted: { type: String },
		},
		sponsored: { type: Boolean, default: false },
		sponsoredUntil: { type: Date },
		// End of a running category placement. Set and cleared together with
		// the two fields above from the sponsorships of the entry, never by a
		// request.
		categorySponsorUntil: { type: Date },
		featured: { type: Boolean, default: false },
		status: {
			type: String,
			enum: ["draft", "published", "archived"],
			default: "draft",
		},
		source: {
			kind: {
				type: String,
				enum: [
					"github",
					"discord",
					"telegram",
					"text-paste",
					"component-library",
					"manual",
					"feed",
					"reference",
					"trending",
				],
			},
			ref: { type: String },
		},
		brandId: { type: mongoose.Schema.Types.ObjectId, ref: "Brand" },
		parentLibraryId: {
			type: Schema.Types.ObjectId,
			ref: "Entry",
		},
		componentLibrarySlug: { type: String },
		componentSlug: { type: String },
		componentPreview: { type: componentPreviewSchema, default: undefined },
		// When the capture job last looked for a demo to photograph.
		previewCheckedAt: { type: Date },
		// Component sync. On a library: the source that found its components
		// ("none" when no source did) and when it last ran. On a component:
		// the source it came from. The note says why a library has no
		// components, or why a component went back to draft.
		componentSource: { type: String, enum: COMPONENT_SOURCES },
		componentSyncedAt: { type: Date },
		componentSyncNote: { type: String },
		// On a component: when the sync last saw it appear or its content
		// change. Unlike `updatedAt`, a sync that finds nothing new leaves it.
		componentChangedAt: { type: Date },
		// GitHub watch, for entries with a GitHub repoUrl. Absent on entries
		// the watch has not checked yet.
		github: { type: githubWatchSchema, default: undefined },
		priceEstimate: { type: String },
		addedBy: { type: String },
		publishedAt: { type: Date },
		sharedAt: { type: Date },
		aiProcessed: { type: Boolean, default: false },
		aiModel: { type: String },
		aiProcessedAt: { type: Date },
		viewCount: { type: Number, default: 0 },
		uniqueViewCount: { type: Number, default: 0 },
		// The keys that say two entries are one product (see entryDedupeKeys),
		// held unique below. Kept by the hooks of entry-dedupe-hooks.ts.
		dedupeKeys: { type: [String], default: undefined },
		// On an archived duplicate: the entry it was merged into. Its page
		// sends people there.
		duplicateOf: { type: Schema.Types.ObjectId, ref: "Entry" },
		// Why the safety checks held a scraped entry back (assessEntryText).
		safetyFlags: { type: [String], default: undefined },
	},
	{ timestamps: true }
);

addEntryDedupeHooks(entrySchema);

entrySchema.index({ kind: 1, slug: 1 }, { unique: true });
// One product, one entry. Partial, so entries without keys (components,
// entries stored before the keys) never clash.
entrySchema.index(
	{ dedupeKeys: 1 },
	{ unique: true, partialFilterExpression: { dedupeKeys: { $exists: true } } }
);
entrySchema.index(
	{ duplicateOf: 1 },
	{ partialFilterExpression: { duplicateOf: { $exists: true } } }
);
entrySchema.index(
	{ kind: 1, parentLibraryId: 1, componentSlug: 1 },
	{
		unique: true,
		partialFilterExpression: { kind: "component" },
	}
);
// The count and the photos on a library card (withComponentCounts). It holds
// every field that read uses, so no component is opened for it (#258).
entrySchema.index({
	kind: 1,
	parentLibraryId: 1,
	status: 1,
	featured: -1,
	name: 1,
	"componentPreview.type": 1,
	"componentPreview.background": 1,
	"componentPreview.url": 1,
});
entrySchema.index({ kind: 1, status: 1, publishedAt: -1 });
// The lists in the "recently updated" order: single components by when the
// sync last saw them change, every other kind by its repository's last push.
// Each ends as the order of the list does (see entryListSort), so a page is
// read from the index and never sorted in memory.
entrySchema.index({
	kind: 1,
	status: 1,
	componentChangedAt: -1,
	publishedAt: -1,
	_id: 1,
});
entrySchema.index({
	kind: 1,
	status: 1,
	"github.pushedAt": -1,
	publishedAt: -1,
	_id: 1,
});
// The lists by GitHub stars.
entrySchema.index({
	kind: 1,
	status: 1,
	"github.stars": -1,
	publishedAt: -1,
	_id: 1,
});
// The sponsored row of a kind page: only entries with a category placement.
entrySchema.index(
	{ kind: 1, categorySponsorUntil: 1 },
	{ partialFilterExpression: { categorySponsorUntil: { $exists: true } } }
);
entrySchema.index({ status: 1, publishedAt: -1 });
entrySchema.index({ status: 1, kind: 1, categories: 1, publishedAt: -1 });
entrySchema.index({ brandId: 1, status: 1, publishedAt: -1 });
entrySchema.index({ kind: 1, componentLibrarySlug: 1, status: 1 });
// The GitHub watch picks the entries checked longest ago.
entrySchema.index(
	{ "github.checkedAt": 1 },
	{ partialFilterExpression: { repoUrl: { $exists: true } } }
);
// The star refresh picks the entries whose stars were read longest ago.
entrySchema.index(
	{ "github.starsCheckedAt": 1 },
	{ partialFilterExpression: { repoUrl: { $exists: true } } }
);
entrySchema.index({ viewCount: -1 });
entrySchema.index({ categories: 1 });
entrySchema.index({ tags: 1 });
// The text index behind keyword search. A hit in the name counts ten times a
// hit in the description. MongoDB keeps one text index per collection and
// does not change the weights of an index that exists, so on an existing
// database a change here is applied by `scripts/sync-text-indexes.ts`, never
// by a request.
export const ENTRY_TEXT_INDEX = {
	fields: {
		name: "text",
		tagline: "text",
		description: "text",
		categories: "text",
		tags: "text",
	},
	weights: { name: 10, tags: 5, categories: 4, tagline: 3, description: 1 },
} as const;
entrySchema.index(ENTRY_TEXT_INDEX.fields, {
	weights: ENTRY_TEXT_INDEX.weights,
});

const Entry = mongoose.models.Entry ?? mongoose.model("Entry", entrySchema);

export type EntryDocument = mongoose.HydratedDocument<
	mongoose.InferSchemaType<typeof entrySchema>
>;
export { Entry };
