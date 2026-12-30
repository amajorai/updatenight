import mongoose from "mongoose";

const { Schema } = mongoose;

const buildEventSchema = new Schema(
	{
		organizerId: { type: String, required: true, index: true },
		organizerHandle: { type: String, required: true },
		organizerName: { type: String, required: true },
		ownerPublic: { type: Boolean, required: true, default: true },
		title: { type: String, required: true, trim: true, maxlength: 120 },
		description: { type: String, required: true, trim: true, maxlength: 4000 },
		type: {
			type: String,
			enum: ["challenge", "hackathon", "meetup"],
			required: true,
		},
		startsAt: { type: Date, required: true, index: true },
		endsAt: { type: Date, required: true },
		mode: { type: String, enum: ["online", "in-person"], required: true },
		location: { type: String, default: "", maxlength: 120 },
		prize: { type: String, default: "", maxlength: 120 },
		registrationUrl: { type: String },
		tags: { type: [String], default: [] },
		participantIds: { type: [String], default: [] },
		status: {
			type: String,
			enum: ["published", "cancelled"],
			default: "published",
		},
		// Made by the form for one sending, so trying again after a lost answer
		// finds this event. Left out when none was sent; never public.
		eventKey: { type: String },
	},
	{ timestamps: true }
);

buildEventSchema.index({ status: 1, ownerPublic: 1, startsAt: 1, endsAt: 1 });
// One event per sending of one person, however often the browser tries.
buildEventSchema.index(
	{ organizerId: 1, eventKey: 1 },
	{
		unique: true,
		partialFilterExpression: { eventKey: { $type: "string" } },
	}
);

const BuildEvent =
	mongoose.models.BuildEvent ?? mongoose.model("BuildEvent", buildEventSchema);

export type BuildEventRecord = mongoose.InferSchemaType<
	typeof buildEventSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { BuildEvent };
