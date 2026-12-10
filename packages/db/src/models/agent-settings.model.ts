import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * The agent settings of one member. A member without a row asks before
 * every change (askBeforeWrites true). Deletes and account changes ask
 * whatever this says.
 */
const agentSettingsSchema = new Schema(
	{
		userId: { type: String, required: true, unique: true },
		askBeforeWrites: { type: Boolean, required: true, default: true },
	},
	{ timestamps: true, versionKey: false }
);

const AgentSettings =
	mongoose.models.AgentSettings ??
	mongoose.model("AgentSettings", agentSettingsSchema);

export { AgentSettings };
