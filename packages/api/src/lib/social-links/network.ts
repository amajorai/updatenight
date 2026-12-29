/** What sending one copy to a network comes to. */
export type SendResult =
	| { kind: "sent"; url: string | null }
	/** It is not there. `retry` when trying later can help. */
	| { kind: "refused"; reason: string; relink?: boolean; retry: boolean }
	/** It may be there. Never sent again without the member. */
	| { kind: "unknown" }
	/** Another server has the job now; this attempt stops. */
	| { kind: "dropped" };

export interface CopyToSend {
	/** When the copy was asked for; the same on every try. */
	createdAt: Date;
	/** The job's id; the same on every try. */
	key: string;
	/** An earlier try may have gone through. */
	maybeSent: boolean;
	/** The post on Update Night. */
	postUrl: string;
	/** Called right before the post request; false stops the attempt. */
	startPosting: () => Promise<boolean>;
	/** The post's words, without Markdown. */
	text: string;
}

/** A problem to show in the form that asked for it. */
export class SocialLinkError extends Error {
	readonly status: 400 | 403 | 409 | 422 | 502;

	constructor(status: 400 | 403 | 409 | 422 | 502, message: string) {
		super(message);
		this.name = "SocialLinkError";
		this.status = status;
	}
}

/** What the network says about an account that was just linked. */
export interface AccountIdentity {
	accountKey: string;
	handle: string;
	origin: string;
	profileUrl: string;
}

export function isOk(status: number): boolean {
	return status >= 200 && status < 300;
}

/** Reads the answer to anything but the post itself: nothing is sent yet. */
export function refusalOf(status: number, network: string): SendResult {
	if (status === 401 || status === 403) {
		return {
			kind: "refused",
			reason: `${network} no longer accepts the sign-in. Link the account again.`,
			relink: true,
			retry: false,
		};
	}
	if (status === 429) {
		return {
			kind: "refused",
			reason: `${network} asks to wait before posting more.`,
			retry: true,
		};
	}
	if (status >= 500) {
		return {
			kind: "refused",
			reason: `${network} has a problem right now.`,
			retry: true,
		};
	}
	return {
		kind: "refused",
		reason: `${network} did not accept the post.`,
		retry: false,
	};
}

/** Reads the answer to the post request: a server error may hide a success. */
export function postOutcome(
	status: number,
	network: string,
	url: () => string | null
): SendResult {
	if (isOk(status)) {
		return { kind: "sent", url: url() };
	}
	return status >= 500 ? { kind: "unknown" } : refusalOf(status, network);
}
