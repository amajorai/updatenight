import mongoose from "mongoose";

const { Schema } = mongoose;

const brandClaimSchema = new Schema(
	{
		brandId: { type: Schema.Types.ObjectId, ref: "Brand", required: true },
		orgId: { type: String, required: true },
		userId: { type: String, required: true },
		status: {
			type: String,
			enum: ["pending", "approved", "rejected"],
			default: "pending",
		},
		note: { type: String },
	},
	{ timestamps: true }
);

const BrandClaim =
	mongoose.models.BrandClaim ?? mongoose.model("BrandClaim", brandClaimSchema);

export { BrandClaim };
