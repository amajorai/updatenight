import mongoose from "mongoose";

const { Schema } = mongoose;

const searchQuotaSchema = new Schema({
	userOrSession: { type: String, required: true },
	dateUtc: { type: String, required: true },
	count: { type: Number, default: 0 },
	expiresAt: { type: Date, required: true },
});

searchQuotaSchema.index({ userOrSession: 1, dateUtc: 1 }, { unique: true });
searchQuotaSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SearchQuota =
	mongoose.models.SearchQuota ??
	mongoose.model("SearchQuota", searchQuotaSchema);

export { SearchQuota };
