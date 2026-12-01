// A stand-in for serverFetch (@/src/lib/server-api) in the unit tests of
// apps/web. The test file mocks the module with it:
//
//   const api = fakeServerFetch();
//   mock.module("@/src/lib/server-api", () => ({ serverFetch: api.serverFetch }));

import { mock } from "bun:test";

// One request: the API path and the options it was sent with.
export interface ServerFetchCall {
	init: RequestInit | undefined;
	path: string;
}

// The parsed answer to one request; an Error makes the request reject with it,
// like serverFetch does for an HTTP error or a network failure.
export type ServerFetchAnswer = (
	path: string,
	init: RequestInit | undefined
) => unknown;

const EMPTY_ANSWER: ServerFetchAnswer = () => ({});

export function fakeServerFetch() {
	const calls: ServerFetchCall[] = [];
	let respond = EMPTY_ANSWER;
	const serverFetch = mock(
		(path: string, init?: RequestInit): Promise<unknown> => {
			calls.push({ path, init });
			const value = respond(path, init);
			return value instanceof Error
				? Promise.reject(value)
				: Promise.resolve(value);
		}
	);
	return {
		serverFetch,
		// Every request since the last reset, in order.
		calls,
		// How the next requests are answered; set it in a test. Starts as {} for
		// every path.
		get respond(): ServerFetchAnswer {
			return respond;
		},
		set respond(next: ServerFetchAnswer) {
			respond = next;
		},
		// Forgets every request and answers with `next` ({} when not given).
		reset(next: ServerFetchAnswer = EMPTY_ANSWER) {
			calls.length = 0;
			serverFetch.mockClear();
			respond = next;
		},
		// The path of every request.
		paths(): string[] {
			return calls.map((call) => call.path);
		},
		// [path, method] of every request, GET when it named no method.
		methods(): [string, string][] {
			return calls.map(({ path, init }) => [path, init?.method ?? "GET"]);
		},
		// The JSON body of request `index`, or undefined when it sent no text body.
		body(index: number): unknown {
			const raw = calls[index]?.init?.body;
			return typeof raw === "string" ? JSON.parse(raw) : undefined;
		},
	};
}
