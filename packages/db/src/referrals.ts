// The referral program on the server: codes, first-touch attribution and
// the states a referral moves through. Nothing here changes a subscription;
// the payment package does that, behind its own switch.
//
// The rules work on a small store interface, so they are tested without a
// database. `mongoReferralStore` is the store the running server uses.

export type {
	AttributionIgnored,
	AttributionInput,
	AttributionResult,
} from "./referral-attribution.ts";
export {
	attributeSignup,
	hashReferralSignal,
	REFERRAL_CLAIM_WINDOW_HOURS,
	requestAddress,
} from "./referral-attribution.ts";
export {
	ensureReferralCode,
	generateReferralCode,
	referralCodeExists,
} from "./referral-codes.ts";
export type {
	PaidOrderInput,
	PaidOrderResult,
	RefundResult,
	RewardClaim,
	RewardClaimRefusal,
} from "./referral-lifecycle.ts";
export {
	claimReferralReward,
	isReferredAndUnpaid,
	listDueReferrals,
	recordReferredOrderPaid,
	recordReferredOrderRefunded,
	rejectReferral,
	releaseReferralReward,
} from "./referral-lifecycle.ts";
export { mongoReferralStore } from "./referral-mongo-store.ts";
export type {
	CapWindow,
	DeviceSignal,
	NewReferral,
	ReferralCodeRecord,
	ReferralListFilter,
	ReferralPatch,
	ReferralRecord,
	ReferralStore,
	ReferralUser,
} from "./referral-store.ts";
