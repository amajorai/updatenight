import mongoose from "mongoose";

const { Schema } = mongoose;

const brandSchema = new Schema(
	{
		name: { type: String, required: true },
		slug: { type: String, required: true, unique: true },
		website: { type: String },
		logo: { type: String },
		description: { type: String },
		verified: { type: Boolean, default: false },
		orgId: { type: String },
	},
	{ timestamps: true }
);

const Brand = mongoose.models.Brand ?? mongoose.model("Brand", brandSchema);

export { Brand };
