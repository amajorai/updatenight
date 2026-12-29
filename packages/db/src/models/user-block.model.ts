import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * One person blocked another. It works in both directions, and the blocked
 * person is not told. Unblocking deletes it.
 */
const userBlockSchema = new Schema(
	{
		blockerId: { type: String, required: true },
		blockedId: { type: String, required: true },
	},
	{
		collection: "user_blocks",
		timestamps: { createdAt: true, updatedAt: false },
	}
);

userBlockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
// The list of a person, newest first, and the removal of an account.
userBlockSchema.index({ blockerId: 1, createdAt: -1 });
userBlockSchema.index({ blockedId: 1 });

const UserBlock =
	mongoose.models.UserBlock ?? mongoose.model("UserBlock", userBlockSchema);

export { UserBlock };
