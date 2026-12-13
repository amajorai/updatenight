import mongoose from "mongoose";

const { Schema } = mongoose;

// The one outreach control row (key "outreach"): the kill switch (off
// until an admin turns sending on), the auto-pause, the ramp step, the
// per-segment feature flags and Security's S sign-off (off by default),
// and the send lease that keeps two servers from sending at once.
const outreachStateSchema = new Schema(
	{
		key: { type: String, required: true },
		sendingEnabled: { type: Boolean, default: false },
		paused: { type: Boolean, default: false },
		pauseReason: { type: String, default: null },
		pausedAt: { type: Date, default: null },
		rampStep: { type: Number, default: 0 },
		rampStepSince: { type: String, default: null },
		firstSendDay: { type: String, default: null },
		lastSendAt: { type: Date, default: null },
		nextSendAt: { type: Date, default: null },
		segmentLive: {
			type: Schema.Types.Mixed,
			default: {
				P1: true,
				P2: true,
				S: false,
				L: false,
				F: false,
				J: false,
			},
		},
		securitySignoff: { type: Boolean, default: false },
		excludedDomains: { type: [String], default: [] },
		// Complaints count from here: a resume starts a clean slate.
		resumedAt: { type: Date, default: null },
		blocklistCheckedAt: { type: Date, default: null },
		blocklistResult: { type: String, default: null },
		// The P1 finder's place in the directory (last entry id read).
		finderCursor: { type: String, default: null },
		leaseOwner: { type: String, default: null },
		leaseUntil: { type: Date, default: null },
	},
	{ timestamps: true, minimize: false }
);

outreachStateSchema.index({ key: 1 }, { unique: true });

const OutreachState =
	mongoose.models.OutreachState ??
	mongoose.model("OutreachState", outreachStateSchema);

// The outreach log: sends skipped and why, pauses, resumes (who and
// when), kill switch and flag changes, imports, webhook events. Addresses
// only masked.
const outreachEventSchema = new Schema({
	at: { type: Date, required: true },
	type: { type: String, required: true },
	actorId: { type: String, default: null },
	detail: { type: String, default: "" },
});

outreachEventSchema.index({ at: -1 });
outreachEventSchema.index({ type: 1, at: -1 });

const OutreachEvent =
	mongoose.models.OutreachEvent ??
	mongoose.model("OutreachEvent", outreachEventSchema);

export { OutreachEvent, OutreachState };
