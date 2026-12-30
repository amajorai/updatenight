/**
 * An in-memory node:dns/promises for the tests of the SSRF guard: no real
 * lookup is made. Import this before guarded-fetch.ts. The workspace runs
 * test files with --isolate, so the mock stays in the file that imports it.
 */
import { mock } from "bun:test";
import type { LookupAddress } from "node:dns";

type DnsAnswer = LookupAddress[] | Error;

/** Answers per host name, used in order; the last one repeats. */
export const dnsAnswers = new Map<string, DnsAnswer[]>();
export const dnsCalls: { host: string; options: unknown }[] = [];

function lookup(host: string, options?: unknown): Promise<LookupAddress[]> {
	dnsCalls.push({ host, options });
	const queue = dnsAnswers.get(host);
	const answer = queue && queue.length > 1 ? queue.shift() : queue?.[0];
	if (!answer) {
		const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), {
			code: "ENOTFOUND",
		});
		return Promise.reject(error);
	}
	if (answer instanceof Error) {
		return Promise.reject(answer);
	}
	return Promise.resolve(answer);
}

mock.module("node:dns/promises", () => ({ lookup, default: { lookup } }));

export const PUBLIC_V4: LookupAddress = { address: "93.184.216.34", family: 4 };
export const OTHER_PUBLIC_V4: LookupAddress = {
	address: "93.184.216.35",
	family: 4,
};
export const PUBLIC_V6: LookupAddress = {
	address: "2606:4700:4700::1111",
	family: 6,
};

export function v4(address: string): LookupAddress {
	return { address, family: 4 };
}

export function v6(address: string): LookupAddress {
	return { address, family: 6 };
}
