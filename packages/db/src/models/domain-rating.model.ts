import { DOMAIN_RATING_OUTCOMES } from "@updatenight/types/domain-rating";
import mongoose from "mongoose";

const { Schema } = mongoose;

/** Old checks go after this time; the scores themselves stay. */
const CHECK_KEEP_SECONDS = 90 * 24 * 60 * 60;

/**
 * The score of one domain on one day, as its source gave it. Written only
 * from a real answer: a day whose check failed has no record.
 */
const domainRatingSchema = new Schema(
	{
		domain: { type: String, required: true },
		/** YYYY-MM-DD in Singapore time, as the view stats. */
		day: { type: String, required: true },
		score: { type: Number, required: true },
		rank: { type: Number, default: null },
		referringDomains: { type: Number, default: null },
		/** The day the source measured the score, YYYY-MM-DD. */
		asOf: { type: String, default: null },
		/** When the email about this new high was taken up; unset until then. */
		highMailAt: Date,
	},
	{ timestamps: { createdAt: true, updatedAt: false } }
);

domainRatingSchema.index({ domain: 1, day: 1 }, { unique: true });

/**
 * One request to the source per domain and day. The record is written before
 * the request, so a second server or a restart does not ask again.
 */
const domainRatingCheckSchema = new Schema(
	{
		domain: { type: String, required: true },
		day: { type: String, required: true },
		startedAt: { type: Date, required: true },
		/** Unset while the check runs. */
		outcome: { type: String, enum: DOMAIN_RATING_OUTCOMES },
	},
	{ timestamps: false }
);

domainRatingCheckSchema.index({ domain: 1, day: 1 }, { unique: true });
domainRatingCheckSchema.index(
	{ startedAt: 1 },
	{ expireAfterSeconds: CHECK_KEEP_SECONDS }
);

const DomainRating =
	mongoose.models.DomainRating ??
	mongoose.model("DomainRating", domainRatingSchema);
const DomainRatingCheck =
	mongoose.models.DomainRatingCheck ??
	mongoose.model("DomainRatingCheck", domainRatingCheckSchema);

export type DomainRatingRecord = mongoose.InferSchemaType<
	typeof domainRatingSchema
> & { _id: mongoose.Types.ObjectId };
export type DomainRatingCheckRecord = mongoose.InferSchemaType<
	typeof domainRatingCheckSchema
> & { _id: mongoose.Types.ObjectId };

export { DomainRating, DomainRatingCheck };
