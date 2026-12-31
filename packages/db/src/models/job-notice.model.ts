import mongoose from "mongoose";

const { Schema } = mongoose;

/**
 * Kept well past the day in which a new job is told about, so a record is
 * always there while the same job could still come up again.
 */
const KEEP_SECONDS = 30 * 24 * 60 * 60;

/**
 * One member was told about one new job. The id is made of both, so the
 * database itself allows one record per job and member: whoever writes it
 * sends the notice, and everybody after that sends none. A notice whose send
 * failed is marked with `sendAgain`, and whoever takes that mark away sends it.
 */
const jobNoticeSchema = new Schema(
	{
		/** <job id>:<user id> */
		_id: { type: String, required: true },
		/** Sends that failed; after the last try the notice is given up. */
		failedTries: { type: Number },
		jobId: { type: String, required: true },
		/** Set while a failed notice waits for the next run. */
		sendAgain: { type: Boolean },
		userId: { type: String, required: true },
	},
	{ timestamps: { createdAt: true, updatedAt: false } }
);

jobNoticeSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });

export type JobNoticeRecord = mongoose.InferSchemaType<typeof jobNoticeSchema>;

const JobNotice =
	mongoose.models.JobNotice ?? mongoose.model("JobNotice", jobNoticeSchema);

export { JobNotice };
