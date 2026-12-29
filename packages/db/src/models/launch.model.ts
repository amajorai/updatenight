import { LAUNCH_LANES, LAUNCH_STATUSES } from "@updatenight/types/launches";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One project on one launch day. The unique indexes are the daily limit: a
 * launch takes a numbered place of its day and lane, and two rows can never
 * hold the same number, however many requests arrive at once. `place` and
 * `openFor` exist only while the row holds them.
 */
const launchSchema = new Schema(
	{
		projectId: { type: String, required: true },
		ownerId: { type: String, required: true },
		/** The UTC day, "2026-12-31". */
		day: { type: String, required: true },
		lane: { type: String, enum: LAUNCH_LANES, required: true },
		/** The number of the place it holds that day, from 1. */
		place: { type: Number },
		/** The project id while this is its open launch: one per project. */
		openFor: { type: String },
		status: { type: String, enum: LAUNCH_STATUSES, required: true },
		/** Who voted for it, on its launch day only. */
		likedBy: { type: [String], default: [] },
		/** Ties the payment event to this row. Never given to anyone. */
		checkoutKey: { type: String },
		checkoutUrl: { type: String, maxlength: 2000 },
		/** A held place is free again after this. */
		holdExpiresAt: { type: Date },
		polarOrderId: { type: String },
		paidAt: { type: Date },
		/** The whole payment went back, so the launch was taken off its day. */
		refundedAt: { type: Date },
	},
	{ timestamps: true }
);

launchSchema.index(
	{ day: 1, lane: 1, place: 1 },
	{ unique: true, partialFilterExpression: { place: { $type: "number" } } }
);
launchSchema.index(
	{ openFor: 1 },
	{ unique: true, partialFilterExpression: { openFor: { $type: "string" } } }
);
launchSchema.index(
	{ checkoutKey: 1 },
	{
		unique: true,
		partialFilterExpression: { checkoutKey: { $type: "string" } },
	}
);
launchSchema.index({ status: 1, day: -1 });
launchSchema.index({ ownerId: 1, day: -1 });

export type LaunchRecord = mongoose.InferSchemaType<typeof launchSchema> & {
	_id: mongoose.Types.ObjectId;
};

const Launch = mongoose.models.Launch ?? mongoose.model("Launch", launchSchema);

export { Launch };
