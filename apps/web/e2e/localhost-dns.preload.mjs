// Resolves every *.localhost name to this machine, as browsers do, for the
// Node processes of signed-in-pages.browser.mjs (the test and, through
// NODE_OPTIONS --import, the Next dev server). The C library of a Linux
// container resolves only localhost itself.

import dns from "node:dns";

const LOCALHOST_SUFFIX = ".localhost";
const lookup = dns.lookup;

dns.lookup = function localhostLookup(hostname, options, callback) {
	const name = typeof hostname === "string" ? hostname.toLowerCase() : "";
	const target = name.endsWith(LOCALHOST_SUFFIX) ? "127.0.0.1" : hostname;
	return lookup.call(this, target, options, callback);
};
