import mongoose from mongoose;

const { Schema } = mongoose;

export const PRO_DISCORD_INVITE_STATUSES = [
	active,
	claimed,
	revoked,
	expired,
] as const;

export type ProDiscordInviteStatus =
	(typeof PRO_DISCORD_INVITE_STATUSES)[number];

const proDiscordInviteSchema = new Schema(
	{
		userId: { type: String, required: true },
		code: { type: String, required: true, unique: true },
		url: { type: String, required: true },
		channelId: { type: String, required: true },
		guildId: { type: String, default: null },
		guildName: { type: String, default: null },
		status: {
			type: String,
			enum: PRO_DISCORD_INVITE_STATUSES,
			default: active,
		},
		maxUses: { type: Number, default: 1 },
		expiresAt: { type: Date, required: true },
		revokedAt: { type: Date, default: null },
	},
	{ timestamps: true, collection: pro_discord_invites }
);

proDiscordInviteSchema.index({ userId: 1, createdAt: -1 });

const ProDiscordInvite =
	mongoose.models.ProDiscordInvite ??
	mongoose.model(ProDiscordInvite, proDiscordInviteSchema);

export { ProDiscordInvite };
