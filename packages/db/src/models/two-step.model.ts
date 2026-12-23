import mongoose from "mongoose";

const { Schema } = mongoose;

// The two-step rule for admins and staff. One row, `_id: "admins"`; without
// it nothing is asked. `noticeUserIds` are the accounts that were already
// staff when the rule started: only they may still work without a method
// until `enforceAt`, so the rule can be tested before it reaches them.
const twoStepPolicySchema = new Schema(
	{
		_id: { type: String },
		enforceAt: { type: Date, required: true },
		noticeUserIds: { type: [String], default: [] },
		startedAt: { type: Date, required: true },
	},
	{ collection: "two_step_policy" }
);

// The last confirmation of one session. `pass` is good for one use of one
// always-ask action.
const twoStepProofSchema = new Schema(
	{
		// The id of the session.
		_id: { type: String },
		userId: { type: String, required: true },
		confirmedAt: { type: Date, required: true },
		expiresAt: { type: Date, required: true },
		pass: {
			type: new Schema(
				{
					action: { type: String, required: true },
					expiresAt: { type: Date, required: true },
				},
				{ _id: false }
			),
			default: null,
		},
	},
	{ collection: "two_step_proofs" }
);
twoStepProofSchema.index({ userId: 1 });
twoStepProofSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Per account: wrong codes in a row, the pause they lead to, the codes used
// last (hashes, so none works twice), and the recovery codes (hashes) of an
// account that has passkeys only. Better Auth keeps the recovery codes of an
// account with an authenticator app.
const twoStepAccountSchema = new Schema(
	{
		// The id of the account.
		_id: { type: String },
		failures: { type: Number, default: 0 },
		lockedUntil: { type: Date, default: null },
		usedCodes: { type: [String], default: [] },
		recoveryCodes: { type: [String], default: [] },
	},
	{ collection: "two_step_accounts" }
);

export const TwoStepPolicy =
	mongoose.models.TwoStepPolicy ??
	mongoose.model("TwoStepPolicy", twoStepPolicySchema);

export const TwoStepProof =
	mongoose.models.TwoStepProof ??
	mongoose.model("TwoStepProof", twoStepProofSchema);

export const TwoStepAccount =
	mongoose.models.TwoStepAccount ??
	mongoose.model("TwoStepAccount", twoStepAccountSchema);
