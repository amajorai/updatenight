/** A checkout that cannot be started because a setting is missing. */
export class CheckoutNotConfiguredError extends Error {}
/** A checkout for something that is not for sale. */
export class CheckoutNotAvailableError extends Error {}

export type FastTrackRefusal =
	| "not_found"
	| "already_fast_tracked"
	| "already_reviewed";
/** A fast-track checkout the caller may not start for that tool request. */
export class FastTrackRefusedError extends CheckoutNotAvailableError {
	readonly reason: FastTrackRefusal;
	constructor(reason: FastTrackRefusal) {
		super("Fast-track review cannot be bought for this request.");
		this.reason = reason;
	}
}
