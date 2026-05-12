import mongoose from "mongoose";

const { Schema } = mongoose;

const sponsorshipSchema = new Schema(
	{
		entryId: { type: Schema.Types.ObjectId, ref: "Entry", required: true },
		startsAt: { type: Date, required: true },
		endsAt: { type: Date, required: true },
		slot: { type: String, required: true },
	},
	{ timestamps: true }
);

const Sponsorship =
	mongoose.models.Sponsorship ??
	mongoose.model("Sponsorship", sponsorshipSchema);

export { Sponsorship };
