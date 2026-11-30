/**
 * A stand-in for the network send of the guarded fetch: every request is
 * recorded and answered 200 with an empty body, overridden by the answer for
 * it. Answers are a list (the nth request gets the nth answer) or a map from
 * the requested URL. Tests only.
 */

import type {
	GuardedRequest,
	GuardedResponse,
	PinnedTarget,
} from "../bulk/guarded-fetch.ts";

type Answer = Partial<GuardedResponse>;

export interface SentRequest {
	request: GuardedRequest;
	target: PinnedTarget;
	url: string;
}

export function fakeSend(answers: Answer[] | Record<string, Answer>) {
	const sent: SentRequest[] = [];
	const send = (
		target: PinnedTarget,
		request: GuardedRequest
	): Promise<GuardedResponse> => {
		const url = target.url.href;
		sent.push({ request, target, url });
		const answer = Array.isArray(answers)
			? answers[sent.length - 1]
			: answers[url];
		return Promise.resolve({
			status: 200,
			headers: {},
			body: new Uint8Array(),
			url,
			...answer,
		});
	};
	return { send, sent };
}
