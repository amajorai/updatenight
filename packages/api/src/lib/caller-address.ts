/**
 * The address a request is counted for on a route that is called both by
 * browsers and by the web server on behalf of a visitor.
 *
 * - A request with an address the web server signed counts for that visitor
 *   (@updatenight/config/visitor-address).
 * - Any other request counts for the address our own proxy saw
 *   (client-address.ts).
 *
 * The second rule would count every visitor behind the web server as one
 * when its requests carry no good signature, for example while only one of
 * the two servers has the secret. So it starts with the first good signature
 * this process sees, and never holds for a sender that has signed before:
 * the web server. Those requests are counted the way each route did before
 * there were signatures (`unsigned`).
 */
import {
	proxyAddress,
	signedVisitorAddress,
	visitorAddressSigning,
} from "@updatenight/config/visitor-address";
import { clientAddress, countedAs } from "./client-address.ts";

/** Far more than there are web servers; only keeps the memory bounded. */
const MAX_WEB_SERVERS = 100;
/** The addresses good signatures came from, the newest last. */
const webServers = new Set<string>();
let webServerSigns = false;

/**
 * Remembers who sent a request with a good signature. True when it has one.
 * The API server calls this for every request, so the rule above starts
 * with the first page that is opened after a restart.
 */
export function noteWebServer(headers: Headers): boolean {
	const visitor = signedVisitorAddress(headers);
	if (visitor === null) {
		return false;
	}
	if (!webServerSigns) {
		webServerSigns = true;
		console.info("[visitor-address] signed by the web server: accepted");
	}
	const sender = proxyAddress(headers);
	// The same address: the web server passed the visitor's own headers on
	// and no proxy stands between the two servers. It names no web server.
	if (sender && countedAs(sender) !== countedAs(visitor)) {
		const counted = countedAs(sender);
		webServers.delete(counted);
		webServers.add(counted);
		if (webServers.size > MAX_WEB_SERVERS) {
			const [oldest] = webServers;
			webServers.delete(oldest);
		}
	}
	return true;
}

export function callerAddress(
	headers: Headers,
	unsigned: () => string
): string {
	if (noteWebServer(headers)) {
		return clientAddress(headers);
	}
	if (!(webServerSigns && visitorAddressSigning())) {
		return unsigned();
	}
	const address = clientAddress(headers);
	return webServers.has(address) ? unsigned() : address;
}

/** Forgets every signature seen, as after a restart. For tests. */
export function forgetWebServers(): void {
	webServers.clear();
	webServerSigns = false;
}
