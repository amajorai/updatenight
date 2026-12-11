import mongoose from "mongoose";

const { Schema } = mongoose;

// The mail address of one admin: handle@updatenight.com, forwarded by a
// Cloudflare Email Routing rule to the admin's own inbox. `ruleId` is the id
// of the rule this feature created; only rules with a stored id are ever
// changed or deleted.
const adminMailAddressSchema = new Schema(
	{
		userId: { type: String, required: true },
		handle: { type: String, required: true },
		destination: { type: String, required: true },
		ruleId: { type: String },
	},
	{ timestamps: true, collection: "admin_mail_addresses" }
);

// One address per admin, and one admin per handle.
adminMailAddressSchema.index({ userId: 1 }, { unique: true });
adminMailAddressSchema.index({ handle: 1 }, { unique: true });

const AdminMailAddress =
	mongoose.models.AdminMailAddress ??
	mongoose.model("AdminMailAddress", adminMailAddressSchema);

export { AdminMailAddress };
