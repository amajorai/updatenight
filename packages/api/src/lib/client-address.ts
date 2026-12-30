/**
 * The network address a request is counted for by the rate limits, read
 * from the only headers a caller cannot write.
 *
 * In production every request reaches the server through Cloudflare, which
 * sets CF-Connecting-IP to the address it saw and overwrites whatever the
 * caller sent under that name. Without it (local runs, or a proxy chain
 * with no Cloudflare in it) the LAST value of X-Forwarded-For is used: each
 * proxy appends the address it saw, so the last value is the one our own
 * proxy wrote, and everything in front of it is the caller's own text.
 * The first value must never be used: a caller who sends a new one with
 * each request would get a new budget each time.
 *
 * An IPv6 caller is counted by its /64, not by its full address: a home
 * line and a cloud server are handed a whole /64, so each of its 2^64
 * addresses would otherwise be a new budget. An IPv4 address that arrives
 * wrapped in IPv6 ("::ffff:203.0.113.7") is counted as that IPv4 address.
 *
 * A /64 is not the most one caller can hold: a site is handed a /48, which
 * is 65,536 networks of the /64 size. clientNetwork names that /48, so a
 * budget that must hold against such a caller can count it as well.
 *
 * A request the web server makes for a visitor carries that visitor's
 * address, signed (@updatenight/config/visitor-address). It comes before
 * the address of the web server itself.
 *
 * This is only right while the server cannot be reached past the proxy. A
 * caller who can connect to it directly can write every header.
 */
import {
	proxyAddress,
	signedVisitorAddress,
} from "@updatenight/config/visitor-address";

/** Requests without any address header share this one name, and one budget. */
const UNKNOWN_ADDRESS = "unknown";

const IPV6_GROUPS = 8;
/** The groups of a /64: the part of an IPv6 address a network hands out. */
const NETWORK_GROUPS = 4;
/** The groups of a /48: what one site is handed, every /64 of it. */
const SITE_GROUPS = 3;
const BITS_PER_GROUP = 16;
/** The groups in front of the IPv4 part of a wrapped address: 80 zero bits. */
const WRAPPED_ZERO_GROUPS = 5;
const WRAPPED_MARK = 0xff_ff;
const BYTE = 256;
const HEX_GROUP_RE = /^[0-9a-f]{1,4}$/;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** The four numbers of a dotted IPv4 address, or null for anything else. */
function ipv4Bytes(text: string): number[] | null {
	const match = IPV4_RE.exec(text);
	if (!match) {
		return null;
	}
	const bytes = match.slice(1).map(Number);
	return bytes.every((byte) => byte < BYTE) ? bytes : null;
}

/** The numbers of one side of a "::", or null when a group is not hex. */
function groupsOf(side: string, last: boolean): number[] | null {
	if (side === "") {
		return [];
	}
	const groups: number[] = [];
	const parts = side.split(":");
	for (const [index, part] of parts.entries()) {
		// Only the very end of an address may be written as IPv4.
		const bytes =
			last && index === parts.length - 1 && part.includes(".")
				? ipv4Bytes(part)
				: null;
		if (bytes) {
			groups.push(bytes[0] * BYTE + bytes[1], bytes[2] * BYTE + bytes[3]);
		} else if (HEX_GROUP_RE.test(part)) {
			groups.push(Number.parseInt(part, 16));
		} else {
			return null;
		}
	}
	return groups;
}

/** The eight groups of an IPv6 address, or null for a text that is none. */
function ipv6Groups(text: string): number[] | null {
	// A zone ("%eth0") names the caller's own network card, not an address.
	const address = text.split("%", 1)[0].toLowerCase();
	const sides = address.split("::");
	if (sides.length > 2) {
		return null;
	}
	const head = groupsOf(sides[0], sides.length === 1);
	const tail = sides.length === 2 ? groupsOf(sides[1], true) : [];
	if (!(head && tail)) {
		return null;
	}
	const written = head.length + tail.length;
	if (sides.length === 1) {
		return written === IPV6_GROUPS ? head : null;
	}
	// A "::" stands for one group of zeros or more.
	if (written >= IPV6_GROUPS) {
		return null;
	}
	return [
		...head,
		...new Array<number>(IPV6_GROUPS - written).fill(0),
		...tail,
	];
}

/** The IPv4 address inside a wrapped one ("::ffff:203.0.113.7"), or null. */
function wrappedIpv4(groups: number[]): string | null {
	const wrapped =
		groups.slice(0, WRAPPED_ZERO_GROUPS).every((group) => group === 0) &&
		groups[WRAPPED_ZERO_GROUPS] === WRAPPED_MARK;
	if (!wrapped) {
		return null;
	}
	return groups
		.slice(WRAPPED_ZERO_GROUPS + 1)
		.flatMap((group) => [Math.floor(group / BYTE), group % BYTE])
		.join(".");
}

/** The first groups of an address as a network: "2001:db8:12:34::/64". */
function networkOf(groups: number[], count: number): string {
	const network = groups
		.slice(0, count)
		.map((group) => group.toString(16))
		.join(":");
	return `${network}::/${count * BITS_PER_GROUP}`;
}

/**
 * What an address is counted as: the /64 of an IPv6 address, the IPv4
 * address inside a wrapped one, and every other text as it is.
 */
export function countedAs(address: string): string {
	if (!address.includes(":")) {
		return address;
	}
	const groups = ipv6Groups(address);
	if (!groups) {
		return address;
	}
	return wrappedIpv4(groups) ?? networkOf(groups, NETWORK_GROUPS);
}

/**
 * The visitor's address the web server signed, else the address the proxy
 * saw. A caller can write neither.
 */
function seenAddress(headers: Headers): string {
	return (
		signedVisitorAddress(headers) ?? proxyAddress(headers) ?? UNKNOWN_ADDRESS
	);
}

export function clientAddress(headers: Headers): string {
	return countedAs(seenAddress(headers));
}

/**
 * The /48 of an IPv6 caller ("2001:db8:12::/48"), for a second, wider
 * budget beside the one of its /64. Null for IPv4 (also wrapped in IPv6)
 * and for a text that is no address: those have no wider network here.
 */
export function clientNetwork(headers: Headers): string | null {
	const address = seenAddress(headers);
	if (!address.includes(":")) {
		return null;
	}
	const groups = ipv6Groups(address);
	return groups && !wrappedIpv4(groups) ? networkOf(groups, SITE_GROUPS) : null;
}
