import { JOB_REMOTE, JOB_ROLES, JOB_TYPES } from "@updatenight/types/jobs";
import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * A job a team (an organization) posts. Only a team with a verified domain
 * may post, and its jobs only list while that is still so. The company name,
 * logo and publisher page are copied from the team when it posts or edits,
 * so the list needs no second read. Applying goes to the team's own link or
 * address; Update Night keeps no applications.
 */
const jobSchema = new Schema(
	{
		orgId: { type: String, required: true, index: true },
		/** The address of the job page: words of the title and a short id. */
		slug: { type: String, required: true, unique: true },
		title: { type: String, required: true, trim: true, maxlength: 100 },
		role: { type: String, enum: JOB_ROLES, required: true },
		remote: { type: String, enum: JOB_REMOTE, required: true },
		type: { type: String, enum: JOB_TYPES, default: "full-time" },
		/** Where, in words: "Singapore", "Europe", "Anywhere". */
		location: { type: String, default: "", trim: true, maxlength: 80 },
		/** Tools and languages, as the team writes them: "TypeScript", "React". */
		stack: { type: [String], default: [] },
		/** The compared keys of the stack ("node.js" reads "nodejs"), for the filter. */
		stackKeys: { type: [String], default: [], index: true },
		description: { type: String, required: true, maxlength: 8000 },
		/** Pay in words, as the team writes it: "S$120k to S$160k". */
		salary: { type: String, default: "", trim: true, maxlength: 80 },
		applyUrl: { type: String, maxlength: 500 },
		applyEmail: { type: String, maxlength: 200 },
		status: {
			type: String,
			enum: ["open", "closed"],
			default: "open",
		},
		/** An open job leaves the list after this. */
		expiresAt: { type: Date, required: true },
		companyName: { type: String, required: true, maxlength: 120 },
		companyLogo: { type: String },
		/** The team's public publisher page, when it runs one. */
		brandSlug: { type: String },
		/** The verified domain of the team when it posted. */
		companyDomain: { type: String, required: true },
		createdBy: { type: String, required: true },
		/** Set once everybody it fits has been told about it; unset until then. */
		noticesSentAt: { type: Date },
	},
	{ timestamps: true }
);

jobSchema.index({ status: 1, expiresAt: 1, createdAt: -1 });
jobSchema.index({ orgId: 1, createdAt: -1 });

export type JobRecord = mongoose.InferSchemaType<typeof jobSchema> & {
	_id: mongoose.Types.ObjectId;
};

const Job = mongoose.models.Job ?? mongoose.model("Job", jobSchema);

export { Job };
