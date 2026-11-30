// A stand-in for globalThis.fetch in the unit tests of apps/web.
//
// Call fakeFetch() once at the top of a test file: it registers an afterEach
// that puts the real fetch back (and the API host setting, when serverUrl is
// given), so every test starts from the real globals.

import { afterEach, mock } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";

// One request the fake got: the URL as a string and the options it was sent with.
export interface FetchCall {
	init: RequestInit | undefined;
	url: string;
}

// Builds the answer to one request; throwing rejects the fetch, like a
// network failure.
export type FetchAnswer = (
	url: string,
	init: RequestInit | undefined
) => Response | Promise<Response>;

const SERVER_URL_ENV = "NEXT_PUBLIC_SERVER_URL";

export function fakeFetch(options: { serverUrl?: string } = {}) {
	const realFetch = globalThis.fetch;
	const serverEnv = savedEnv(SERVER_URL_ENV);
	const calls: FetchCall[] = [];

	afterEach(() => {
		globalThis.fetch = realFetch;
		serverEnv.restore();
	});

	return {
		// Every request since the last answer() call, in order.
		calls,
		// Answers every request with `respond` from now on, forgets earlier
		// calls and points the API host at serverUrl when it was given.
		// Returns the mock, for call count checks.
		answer(respond: FetchAnswer) {
			if (options.serverUrl !== undefined) {
				setEnv(SERVER_URL_ENV, options.serverUrl);
			}
			calls.length = 0;
			const fake = mock(
				(input: string | URL | Request, init?: RequestInit) => {
					const url = input instanceof Request ? input.url : String(input);
					calls.push({ url, init });
					return Promise.resolve().then(() => respond(url, init));
				}
			);
			globalThis.fetch = fake as unknown as typeof fetch;
			return fake;
		},
	};
}
