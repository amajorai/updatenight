import { USAGE_NAME_MAX, USAGE_TOOLS } from "@updatenight/types/usage";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One day of one model in one project of one coding tool, as `un usage
 * --sync` sends it (packages/types/src/usage.ts). Totals only: no prompts,
 * no code, no paths. Stored only while the owner's builder profile has
 * usageSharing on; turning it off deletes every row.
 */
const usageDaySchema = new Schema(
	{
		userId: { type: String, required: true },
		/** YYYY-MM-DD in the owner's local time. */
		day: { type: String, required: true },
		tool: { type: String, enum: USAGE_TOOLS, required: true },
		model: { type: String, required: true, maxlength: USAGE_NAME_MAX },
		/** The last part of the working folder's name, or "" when unknown. */
		project: { type: String, default: "", maxlength: USAGE_NAME_MAX },
		inputTokens: { type: Number, required: true, min: 0 },
		outputTokens: { type: Number, required: true, min: 0 },
		cacheReadTokens: { type: Number, required: true, min: 0 },
		cacheWriteTokens: { type: Number, required: true, min: 0 },
		costUsd: { type: Number, required: true, min: 0 },
		updatedAt: { type: Date, required: true, default: () => new Date() },
	},
	{ versionKey: false }
);

// One row per owner, day, tool, model and project: a sync replaces the days
// it sends.
usageDaySchema.index(
	{ userId: 1, day: 1, tool: 1, model: 1, project: 1 },
	{ unique: true }
);
// The leaderboard of a day or a week reads every row since that day.
usageDaySchema.index({ day: 1 });

const UsageDay =
	mongoose.models.UsageDay ?? mongoose.model("UsageDay", usageDaySchema);

export type UsageDayRecord = mongoose.InferSchemaType<typeof usageDaySchema> & {
	_id: mongoose.Types.ObjectId;
};

export { UsageDay };
