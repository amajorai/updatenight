import mongoose from "mongoose";

const { Schema } = mongoose;

const auditLogSchema = new Schema({
	actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
	action: { type: String, required: true },
	targetId: { type: String },
	at: { type: Date, default: Date.now },
	meta: { type: Schema.Types.Mixed, default: {} },
});

auditLogSchema.index({ actorId: 1, at: -1 });
auditLogSchema.index({ action: 1, at: -1 });

const AuditLog =
	mongoose.models.AuditLog ?? mongoose.model("AuditLog", auditLogSchema);

export { AuditLog };
