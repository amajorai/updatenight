import {
	CAMPAIGN_STATUSES,
	DEAL_COUNTRY_PATTERN,
	DEAL_KINDS,
} from "@updatenight/types/deals";
import mongoose from "mongoose";

const { Schema } = mongoose;

const campaignSchema = new Schema(
	{
		slug: { type: String, required: true },
		name: { type: String, required: true },
		description: { type: String },
		startsAt: { type: Date, required: true },
		endsAt: { type: Date, required: true },
		// ISO 3166 alpha-2 codes, or "WW" for a worldwide campaign.
		countries: {
			type: [{ type: String, match: DEAL_COUNTRY_PATTERN }],
			default: [],
		},
		kinds: { type: [{ type: String, enum: DEAL_KINDS }], default: [] },
		// When invites and reminders go out (30 and 7 days before startsAt by
		// default, set by whoever creates the campaign).
		inviteAt: { type: Date, required: true },
		reminderAt: { type: Date, required: true },
		// Set once by the invite sender when bounces or complaints pass their
		// limit. Nothing more goes out for this campaign until an admin clears it.
		sendingStopAt: { type: Date },
		sendingStopReason: { type: String },
		// Moved forward by the calendar job, never by a public request.
		status: {
			type: String,
			enum: CAMPAIGN_STATUSES,
			default: "upcoming",
		},
	},
	{ timestamps: true }
);

campaignSchema.index({ slug: 1 }, { unique: true });
// The campaign picker (open and upcoming by start) and the calendar job.
campaignSchema.index({ status: 1, startsAt: 1 });
campaignSchema.index({ inviteAt: 1 });

const Campaign =
	mongoose.models.Campaign ?? mongoose.model("Campaign", campaignSchema);

export { Campaign };
