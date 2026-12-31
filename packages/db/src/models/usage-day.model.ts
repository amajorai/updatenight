import { USAGE_NAME_MAX, USAGE_TOOLS } from "@updatenight/types/usage";
import mongoose from "mongoose";
import { USAGE_DAY_KEY } from "../usage-device-migration.ts";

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
		/**
		 * The random id the CLI made for the computer, or "" from a CLI that
		 * sends none. Never shown to anybody.
		 */
		device: { type: String, default: "", maxlength: 36 },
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

// One row per owner, computer, day, tool, model and project: a sync replaces
// the days it sends, of its own computer only. A database with the index from
// before the computers needs scripts/migrate-usage-devices.ts.
usageDaySchema.index(USAGE_DAY_KEY, { unique: true });
// The leaderboard of a day or a week reads every row since that day.
usageDaySchema.index({ day: 1 });

const UsageDay =
	mongoose.models.UsageDay ?? mongoose.model("UsageDay", usageDaySchema);

export type UsageDayRecord = mongoose.InferSchemaType<typeof usageDaySchema> & {
	_id: mongoose.Types.ObjectId;
};

export { UsageDay };
