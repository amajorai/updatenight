import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * The agent settings of one member. A member without a row asks before
 * every change (askBeforeWrites true). Turned off, only saving a tool runs
 * without a card; every other change asks whatever this says.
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
