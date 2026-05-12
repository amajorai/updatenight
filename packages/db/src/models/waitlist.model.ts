import mongoose from "mongoose";

const { Schema } = mongoose;

const waitlistSchema = new Schema({
	email: { type: String, required: true, lowercase: true, trim: true },
	source: { type: String },
	createdAt: { type: Date, default: Date.now },
});

waitlistSchema.index({ email: 1 }, { unique: true });

const Waitlist =
	mongoose.models.Waitlist ?? mongoose.model("Waitlist", waitlistSchema);

export { Waitlist };
