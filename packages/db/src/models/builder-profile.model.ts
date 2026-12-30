import mongoose from "mongoose";

const { Schema } = mongoose;

const builderProfileSchema = new Schema(
	{
		userId: { type: String, required: true, unique: true, index: true },
		handle: {
			type: String,
			required: true,
			unique: true,
			lowercase: true,
			trim: true,
		},
		// The handles this profile had before: their links lead to it until
		// somebody else takes the handle.
		earlierHandles: { type: [String], default: [], index: true },
		displayName: { type: String, required: true, trim: true, maxlength: 80 },
		accountType: {
			type: String,
			enum: ["builder", "employer"],
			required: true,
			default: "builder",
		},
		headline: { type: String, default: "", maxlength: 120 },
		bio: { type: String, default: "", maxlength: 600 },
		isPublic: { type: Boolean, default: true },
		location: { type: String, default: "", maxlength: 80 },
		// The world map: off until the owner turns it on and picks a country or
		// city from the list in @updatenight/types/map-places. The free-text
		// location above never puts anyone on the map.
		onMap: { type: Boolean, default: false },
		mapPlace: { type: String, default: "", maxlength: 80 },
		skills: { type: [String], default: [] },
		openToWork: { type: Boolean, default: false },
		websiteUrl: { type: String },
		// Token usage (`un usage --sync`): off until the owner turns it on. With
		// sharing on, the CLI may sync and the profile shows a usage card. The
		// leaderboard is a second, separate choice and needs sharing as well.
		usageSharing: { type: Boolean, default: false },
		usageOnLeaderboard: { type: Boolean, default: false },
	},
	{ timestamps: true }
);

const BuilderProfile =
	mongoose.models.BuilderProfile ??
	mongoose.model("BuilderProfile", builderProfileSchema);

export type BuilderProfileRecord = mongoose.InferSchemaType<
	typeof builderProfileSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { BuilderProfile };
