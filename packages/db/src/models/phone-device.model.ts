import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One phone that gets a member's alerts from the app. The token is the
 * address Expo's push service gave that phone; a phone where another member
 * turns alerts on moves its row to that member. Deleted when the member turns
 * alerts off there, signs out there, or the push service says the token is
 * dead. `ticketId` is the last send whose receipt was not read yet: Expo
 * names most dead tokens only there, some minutes after the send.
 */
const phoneDeviceSchema = new Schema(
	{
		userId: { type: String, required: true },
		token: { type: String, required: true },
		platform: { type: String, enum: ["android", "ios"], required: true },
		ticketId: { type: String },
		ticketAt: { type: Date },
	},
	{ timestamps: true }
);

phoneDeviceSchema.index({ token: 1 }, { unique: true });
phoneDeviceSchema.index({ userId: 1 });
phoneDeviceSchema.index({ ticketAt: 1 }, { sparse: true });

const PhoneDevice =
	mongoose.models.PhoneDevice ??
	mongoose.model("PhoneDevice", phoneDeviceSchema);

export type PhoneDeviceRecord = mongoose.InferSchemaType<
	typeof phoneDeviceSchema
> & {
	_id: mongoose.Types.ObjectId;
};

export { PhoneDevice };
