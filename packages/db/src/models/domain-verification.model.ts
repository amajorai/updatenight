import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A domain a team (an organization) says it owns, and the proof of it. The
 * team puts the token in a DNS TXT record, a meta tag on its home page or a
 * file under /.well-known; a check reads one of them and marks the domain
 * verified. Verified domains are read again from time to time, and the badge
 * goes when the proof is gone. One person proves the domain of their own
 * projects the same way, held under "user:<id>" instead of a team's id.
 */
const domainVerificationSchema = new Schema(
	{
		/** The team, or "user:<id>" for one person's own proof. */
		orgId: { type: String, required: true, index: true },
		/** Lower case host name without "www.", e.g. "acme.com". */
		domain: { type: String, required: true, lowercase: true, trim: true },
		/** The secret part of the record; random per team and domain. */
		token: { type: String, required: true },
		status: {
			type: String,
			enum: ["pending", "verified", "lapsed"],
			default: "pending",
			index: true,
		},
		/** Where the proof was found the last time it was found. */
		method: { type: String, enum: ["dns", "meta", "file"] },
		createdBy: { type: String, required: true },
		verifiedAt: { type: Date },
		lastCheckedAt: { type: Date },
		lastOkAt: { type: Date },
		/** Checks in a row that found no proof; two drop a verified domain. */
		failCount: { type: Number, default: 0 },
		/** When the next automatic check is due. */
		nextCheckAt: { type: Date, index: true },
	},
	{ timestamps: true }
);

domainVerificationSchema.index({ orgId: 1, domain: 1 }, { unique: true });
domainVerificationSchema.index({ domain: 1, status: 1 });

export type DomainVerificationRecord = mongoose.InferSchemaType<
	typeof domainVerificationSchema
> & { _id: mongoose.Types.ObjectId };

const DomainVerification =
	mongoose.models.DomainVerification ??
	mongoose.model("DomainVerification", domainVerificationSchema);

export { DomainVerification };
