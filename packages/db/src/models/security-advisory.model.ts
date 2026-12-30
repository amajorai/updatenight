import {
	ADVISORY_ECOSYSTEMS,
	ADVISORY_SEVERITIES,
} from "@updatenight/types/security-advisories";
import mongoose from "mongoose";

const { Schema } = mongoose;

const packageSchema = new Schema(
	{
		ecosystem: { type: String, enum: ADVISORY_ECOSYSTEMS, required: true },
		name: { type: String, required: true },
		affected: { type: String, default: "" },
		fixed: { type: String, default: "" },
	},
	{ _id: false }
);

const entrySchema = new Schema(
	{
		kind: { type: String, required: true },
		slug: { type: String, required: true },
		name: { type: String, required: true },
	},
	{ _id: false }
);

/**
 * One security advisory of the GitHub Advisory Database. Every text is plain
 * text from the feed. `publishedAt` and `updatedAt` are the source's own
 * dates, so the schema keeps no timestamps of its own.
 */
const securityAdvisorySchema = new Schema(
	{
		ghsaId: { type: String, required: true, unique: true },
		cveId: { type: String, default: null },
		title: { type: String, required: true },
		summary: { type: String, default: "" },
		severity: { type: String, enum: ADVISORY_SEVERITIES, required: true },
		score: { type: Number, default: null },
		packages: { type: [packageSchema], default: [] },
		/** The ecosystems of `packages`, once each, for the filter. */
		ecosystems: { type: [String], default: [] },
		sourceRepo: { type: String, default: null },
		references: { type: [String], default: [] },
		publishedAt: { type: Date, required: true },
		updatedAt: { type: Date, required: true },
		/** Set when the advisory was taken back; it is not listed then. */
		withdrawnAt: { type: Date, default: null },
		/** Whether CISA lists the CVE as used in real attacks. */
		exploited: { type: Boolean, default: false },
		/** The addresses that name the affected software exactly. */
		matchUrls: { type: [String], default: [] },
		/** The published directory entries with one of `matchUrls`. */
		entries: { type: [entrySchema], default: [] },
		/** When `entries` was last worked out; null asks for it again. */
		matchedAt: { type: Date, default: null },
	},
	{ timestamps: false }
);

securityAdvisorySchema.index({ withdrawnAt: 1, publishedAt: -1 });
securityAdvisorySchema.index({ severity: 1, publishedAt: -1 });
securityAdvisorySchema.index({ ecosystems: 1, publishedAt: -1 });
securityAdvisorySchema.index({ cveId: 1 });
securityAdvisorySchema.index({ matchedAt: 1 });
// The advisories of one entry, for the line on its page.
securityAdvisorySchema.index({ "entries.slug": 1, "entries.kind": 1 });

/**
 * How far the feed was read: one record. The lease lets one server work at a
 * time, and `nextAt` says when the feed is due again.
 */
const securityFeedStateSchema = new Schema(
	{
		key: { type: String, required: true, unique: true },
		/** Advisories updated up to this time are stored. */
		cursor: { type: Date, default: null },
		exploitedEtag: { type: String, default: null },
		exploitedIds: { type: [String], default: [] },
		leaseId: { type: String, default: null },
		leaseUntil: { type: Date, required: true },
		nextAt: { type: Date, required: true },
		lastRunAt: { type: Date, default: null },
		lastOutcome: { type: String, default: null },
	},
	{ timestamps: false }
);

const SecurityAdvisory =
	mongoose.models.SecurityAdvisory ??
	mongoose.model("SecurityAdvisory", securityAdvisorySchema);
const SecurityFeedState =
	mongoose.models.SecurityFeedState ??
	mongoose.model("SecurityFeedState", securityFeedStateSchema);

export type SecurityAdvisoryRecord = mongoose.InferSchemaType<
	typeof securityAdvisorySchema
> & { _id: mongoose.Types.ObjectId };
export type SecurityFeedStateRecord = mongoose.InferSchemaType<
	typeof securityFeedStateSchema
> & { _id: mongoose.Types.ObjectId };

export { SecurityAdvisory, SecurityFeedState };
