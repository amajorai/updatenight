// Stands in for node:https and node:dns in the API's guarded requests, see
// outside.preload.mjs.

import { request as plain } from "node:http";
import { ASKED, isMadeUp, OUTSIDE } from "./outside.mjs";

/** Any public address: the request goes to outside.mjs all the same. */
const PUBLIC = { address: "93.184.216.34", family: 4 };

export function lookup(hostname, options) {
	if (!isMadeUp(hostname)) {
		return Promise.reject(
			Object.assign(new Error(`${hostname} is not a made-up site`), {
				code: "ENOTFOUND",
			})
		);
	}
	return Promise.resolve(options?.all ? [PUBLIC] : PUBLIC);
}

export function request(url, options, onResponse) {
	return plain(
		new URL(OUTSIDE),
		{
			headers: { ...options.headers, [ASKED]: String(url) },
			method: options.method,
			signal: options.signal,
		},
		onResponse
	);
}
