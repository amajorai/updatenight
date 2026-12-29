import {
	PRO_DISCORD_REASONS,
	PRO_DISCORD_STATES,
} from "@updatenight/types/pro-discord";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One member's place in the private Discord group of Pro
 * (packages/api/src/lib/pro-discord). `discordUserId` is there only while the
 * place is joining or joined, so a freed Discord account can serve another
 * member. What the site itself gave is written down before it is given:
 * only that is taken away when Pro ends.
 */
const proDiscordSeatSchema = new Schema(
	{
		userId: { type: String, required: true },
		state: { type: String, enum: PRO_DISCORD_STATES, default: "none" },
		reason: { type: String, enum: PRO_DISCORD_REASONS },
		/** SHA-256 of the one-time state of the running Discord sign-in. */
		stateHash: { type: String },
		stateExpiresAt: { type: Date },
		discordUserId: { type: String },
		discordName: { type: String },
		/** The sealed Discord access token; removed once the member is in. */
		sealedToken: { type: String },
		tokenExpiresAt: { type: Date },
		/** The server and role of this place, also after the settings change. */
		guildId: { type: String },
		roleId: { type: String },
		/** Last time Discord said the account was not in the server. */
		absentAt: { type: Date },
		/** True when the site brought the account into the server. */
		addedByUs: { type: Boolean },
		/** True when the site gave the role; false when they already had it. */
		roleGiven: { type: Boolean },
		/** Discord's own join time; another value means they joined anew. */
		memberSince: { type: Date },
		/** When the site first saw that Pro had ended. */
		endingSince: { type: Date },
		/** Tries in a row that Discord did not finish. */
		attempts: { type: Number, default: 0 },
		/** When the job looks at this place again; unset when nothing is due. */
		nextCheckAt: { type: Date },
		checkedAt: { type: Date },
		/** Only one server works on a place at a time. */
		leaseUntil: { type: Date },
	},
	{ timestamps: true }
);

proDiscordSeatSchema.index({ userId: 1 }, { unique: true });
// One Discord account serves one member.
proDiscordSeatSchema.index(
	{ discordUserId: 1 },
	{
		unique: true,
		partialFilterExpression: { discordUserId: { $type: "string" } },
	}
);
proDiscordSeatSchema.index({ nextCheckAt: 1 });

const ProDiscordSeat =
	mongoose.models.ProDiscordSeat ??
	mongoose.model("ProDiscordSeat", proDiscordSeatSchema);

export type ProDiscordSeatRecord = mongoose.InferSchemaType<
	typeof proDiscordSeatSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { ProDiscordSeat };
