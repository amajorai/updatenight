import { READING_KEEP_DAYS, READING_TABS } from "@updatenight/types";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * Where one member is in one tab of the home feed: the row where reading
 * stopped and the newest row seen. Each is an id and the time the row stands
 * at, so a deleted post still marks its place. `readAt` is when they read it:
 * the later one of two devices wins.
 */
const feedReadingSchema = new Schema(
	{
		userId: { type: String, required: true },
		tab: { type: String, enum: READING_TABS, required: true },
		newestAt: { type: Date, required: true },
		newestId: { type: String, required: true },
		stoppedAt: { type: Date, required: true },
		stoppedId: { type: String, required: true },
		readAt: { type: Date, required: true },
	},
	{ versionKey: false }
);

feedReadingSchema.index({ userId: 1, tab: 1 }, { unique: true });
feedReadingSchema.index(
	{ readAt: 1 },
	{ expireAfterSeconds: READING_KEEP_DAYS * 86_400 }
);

const FeedReading =
	mongoose.models.FeedReading ??
	mongoose.model("FeedReading", feedReadingSchema);

export type FeedReadingRecord = mongoose.InferSchemaType<
	typeof feedReadingSchema
> & { _id: mongoose.Types.ObjectId };

export { FeedReading };
