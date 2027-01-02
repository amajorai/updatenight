import {
	ISSUE_LINK_SECTIONS,
	ISSUE_STATUSES,
	ISSUE_WRITERS,
	NEWSLETTER_KINDS,
} from "@updatenight/types/newsletter";
import mongoose from "mongoose";

const { Schema } = mongoose;

const toolPickSchema = new Schema(
	{
		entryId: { type: String, required: true },
		kind: { type: String, required: true },
		slug: { type: String, required: true },
		name: { type: String, required: true },
		tagline: { type: String, default: "" },
		blurb: { type: String, default: "" },
		url: { type: String, required: true },
		image: { type: String },
		pricing: { type: String },
		stars: { type: Number },
	},
	{ _id: false }
);

const newsPickSchema = new Schema(
	{
		newsId: { type: String, required: true },
		title: { type: String, required: true },
		blurb: { type: String, default: "" },
		sourceName: { type: String, required: true },
		sourceUrl: { type: String, required: true },
		url: { type: String, required: true },
		image: { type: String },
		postedAt: { type: String, required: true },
	},
	{ _id: false }
);

const trendingPickSchema = new Schema(
	{
		name: { type: String, required: true },
		description: { type: String, default: "" },
		url: { type: String, required: true },
		signal: { type: Number, default: 0 },
		videos: { type: Number, default: 0 },
	},
	{ _id: false }
);

const linkSchema = new Schema(
	{
		url: { type: String, required: true },
		label: { type: String, required: true },
		section: { type: String, enum: ISSUE_LINK_SECTIONS, required: true },
		clicks: { type: Number, default: 0 },
		uniqueClicks: { type: Number, default: 0 },
	},
	{ _id: false }
);

// The picture of the issue. `take` is how often it was drawn: "Make again" in
// the admin draws the next one. After the send it never changes.
const bannerSchema = new Schema(
	{
		url: { type: String, required: true },
		width: { type: Number, required: true },
		height: { type: Number, required: true },
		alt: { type: String, required: true },
		take: { type: Number, default: 0 },
		madeAt: { type: Date, required: true },
	},
	{ _id: false }
);

// One issue per kind and day. The content is stored when the issue is made,
// so what was sent can be read later and the archive shows the same words.
const newsletterIssueSchema = new Schema(
	{
		kind: { type: String, enum: NEWSLETTER_KINDS, required: true },
		// The local day the issue is for, "2026-12-05".
		periodKey: { type: String, required: true },
		slug: { type: String, required: true },
		// What the issue covers and when it is due.
		windowStart: { type: Date, required: true },
		windowEnd: { type: Date, required: true },
		scheduledAt: { type: Date, required: true },
		status: { type: String, enum: ISSUE_STATUSES, default: "draft" },
		writer: { type: String, enum: ISSUE_WRITERS, default: "rules" },
		writerModel: { type: String },
		content: {
			subject: { type: String, required: true },
			preheader: { type: String, default: "" },
			intro: { type: String, default: "" },
			tools: { type: [toolPickSchema], default: [] },
			news: { type: [newsPickSchema], default: [] },
			trending: { type: [trendingPickSchema], default: [] },
			sponsor: {
				type: new Schema(
					{
						name: { type: String, required: true },
						text: { type: String, required: true },
						url: { type: String, required: true },
					},
					{ _id: false }
				),
				default: undefined,
			},
		},
		banner: { type: bannerSchema, default: undefined },
		// Every link of the email, in the order of the tracking indexes.
		links: { type: [linkSchema], default: [] },
		stats: {
			recipients: { type: Number, default: 0 },
			sent: { type: Number, default: 0 },
			delivered: { type: Number, default: 0 },
			failed: { type: Number, default: 0 },
			leftOut: { type: Number, default: 0 },
			opened: { type: Number, default: 0 },
			opens: { type: Number, default: 0 },
			clicked: { type: Number, default: 0 },
			clicks: { type: Number, default: 0 },
			unsubscribed: { type: Number, default: 0 },
			bounced: { type: Number, default: 0 },
			complained: { type: Number, default: 0 },
		},
		// One sender at a time: the run that holds the issue renews this while
		// it works, and another run only takes over once it has passed.
		lockUntil: { type: Date },
		sendStartedAt: { type: Date },
		sentAt: { type: Date },
		// When the alerts about this issue went out (packages/api/src/lib/alerts).
		alertsSentAt: { type: Date },
		// While they go out: the last member told (members are told in the order
		// of their ids), and until when the server that tells them holds the issue.
		alertsDoneUpTo: { type: String },
		alertsLockUntil: { type: Date },
		haltReason: { type: String },
		// The admin that edited the words, when one did.
		editedBy: { type: String },
	},
	{ timestamps: true }
);

newsletterIssueSchema.index({ kind: 1, periodKey: 1 }, { unique: true });
newsletterIssueSchema.index({ slug: 1 }, { unique: true });
// The archive: sent issues, newest first.
newsletterIssueSchema.index({ status: 1, sentAt: -1 });

const NewsletterIssue =
	mongoose.models.NewsletterIssue ??
	mongoose.model("NewsletterIssue", newsletterIssueSchema);

export { NewsletterIssue };
