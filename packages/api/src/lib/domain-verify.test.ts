import { describe, expect, test } from "bun:test";
import {
	checkDomain,
	type DomainReaders,
	fileHasToken,
	hostOnDomain,
	htmlHasToken,
	MISSES_TO_LAPSE,
	newDomainToken,
	nextState,
	normalizeDomain,
	proofPlaces,
	proofValue,
	RECHECK_MISS_MS,
	RECHECK_OK_MS,
	txtHasToken,
	UNREAD_GRACE_MS,
	websiteHost,
} from "./domain-verify.ts";
import { UnreadError } from "./unread-error.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";
const HEX_32 = /^[a-f0-9]{32}$/;

describe("normalizeDomain", () => {
	test("keeps the bare host, lower case, without www, scheme, path or port", () => {
		expect(normalizeDomain("Acme.com")).toBe("acme.com");
		expect(normalizeDomain(" https://www.Acme.com/about?x=1 ")).toBe(
			"acme.com"
		);
		expect(normalizeDomain("acme.com:8443")).toBe("acme.com");
		expect(normalizeDomain("docs.acme.co.uk.")).toBe("docs.acme.co.uk");
		expect(normalizeDomain("xn--bcher-kva.example")).toBe(
			"xn--bcher-kva.example"
		);
	});

	test("refuses what is not a public domain name", () => {
		for (const bad of [
			"",
			"localhost",
			"acme",
			"127.0.0.1",
			"[::1]",
			"printer.local",
			"-acme.com",
			"acme-.com",
			"acme.c",
			"a b.com",
			"x".repeat(301),
		]) {
			expect(normalizeDomain(bad)).toBeNull();
		}
	});
});

describe("proof readers", () => {
	test("a fresh token is 32 hex characters and new each time", () => {
		const a = newDomainToken();
		expect(a).toMatch(HEX_32);
		expect(newDomainToken()).not.toBe(a);
	});

	test("TXT records match the whole value, chunks joined", () => {
		const value = proofValue(TOKEN);
		expect(txtHasToken([["v=spf1 -all"], [value]], TOKEN)).toBe(true);
		expect(txtHasToken([[value.slice(0, 10), value.slice(10)]], TOKEN)).toBe(
			true
		);
		expect(txtHasToken([[`${value}x`]], TOKEN)).toBe(false);
		expect(txtHasToken([], TOKEN)).toBe(false);
	});

	test("the meta tag counts with the token or the whole value, any quotes or order", () => {
		expect(
			htmlHasToken(
				`<head><meta name="updatenight-verification" content="${TOKEN}"></head>`,
				TOKEN
			)
		).toBe(true);
		expect(
			htmlHasToken(
				`<meta content='${proofValue(TOKEN)}' name='updatenight-verification' />`,
				TOKEN
			)
		).toBe(true);
		expect(
			htmlHasToken(
				`<meta name="description" content="${TOKEN}"><meta name="updatenight-verification" content="other">`,
				TOKEN
			)
		).toBe(false);
	});

	test("the well-known file counts with the token on any line", () => {
		expect(fileHasToken(`\n  ${TOKEN}  \n`, TOKEN)).toBe(true);
		expect(fileHasToken(`other\r\n${proofValue(TOKEN)}\r\n`, TOKEN)).toBe(true);
		expect(fileHasToken(`x${TOKEN}`, TOKEN)).toBe(false);
	});

	test("hosts on a domain include its subdomains only", () => {
		expect(hostOnDomain("acme.com", "acme.com")).toBe(true);
		expect(hostOnDomain("Docs.Acme.com.", "acme.com")).toBe(true);
		expect(hostOnDomain("notacme.com", "acme.com")).toBe(false);
		expect(hostOnDomain("acme.com.evil.io", "acme.com")).toBe(false);
	});

	test("websiteHost reads addresses with or without a scheme", () => {
		expect(websiteHost("https://www.acme.com/x")).toBe("www.acme.com");
		expect(websiteHost("acme.com")).toBe("acme.com");
		expect(websiteHost("")).toBeNull();
		expect(websiteHost(null)).toBeNull();
	});
});

function readers(found: {
	txt?: Record<string, string[][]>;
	pages?: Record<string, string>;
}): DomainReaders & { asked: string[] } {
	const asked: string[] = [];
	return {
		asked,
		resolveTxt: (name) => {
			asked.push(`dns:${name}`);
			return Promise.resolve(found.txt?.[name] ?? []);
		},
		fetchText: (url, _accept, allowHost) => {
			asked.push(url);
			const page = allowHost(new URL(url).hostname)
				? found.pages?.[url]
				: undefined;
			return page === undefined
				? Promise.reject(new Error("not found"))
				: Promise.resolve(page);
		},
	};
}

describe("checkDomain", () => {
	test("finds a TXT record on the domain or on _updatenight", async () => {
		expect(
			await checkDomain(
				"acme.com",
				TOKEN,
				readers({ txt: { "acme.com": [[proofValue(TOKEN)]] } })
			)
		).toEqual({ ok: true, method: "dns" });
		expect(
			await checkDomain(
				"acme.com",
				TOKEN,
				readers({ txt: { "_updatenight.acme.com": [[proofValue(TOKEN)]] } })
			)
		).toEqual({ ok: true, method: "dns" });
	});

	test("falls back to the file, then the home page", async () => {
		expect(
			await checkDomain(
				"acme.com",
				TOKEN,
				readers({
					pages: {
						"https://acme.com/.well-known/updatenight-verification.txt": TOKEN,
					},
				})
			)
		).toEqual({ ok: true, method: "file" });
		expect(
			await checkDomain(
				"acme.com",
				TOKEN,
				readers({
					pages: {
						"https://www.acme.com/": `<meta name="updatenight-verification" content="${TOKEN}">`,
					},
				})
			)
		).toEqual({ ok: true, method: "meta" });
	});

	test("answers not found when nothing holds the token, and never asks with a bad token", async () => {
		expect(await checkDomain("acme.com", TOKEN, readers({}))).toEqual({
			ok: false,
			method: null,
		});
		const r = readers({ txt: { "acme.com": [["updatenight-verification="]] } });
		expect(await checkDomain("acme.com", "", r)).toEqual({
			ok: false,
			method: null,
		});
		expect(r.asked).toEqual([]);
	});

	const file = "/.well-known/updatenight-verification.txt";
	const tag = `<meta name="updatenight-verification" content="${TOKEN}">`;

	test("a platform is proven by its own DNS record, never by a page or a name on it", async () => {
		for (const domain of ["pages.dev", "github.com"]) {
			const others = readers({
				txt: { [`_updatenight.${domain}`]: [[proofValue(TOKEN)]] },
				pages: {
					[`https://${domain}${file}`]: TOKEN,
					[`https://${domain}/`]: tag,
					[`https://www.${domain}/`]: tag,
				},
			});
			expect((await checkDomain(domain, TOKEN, others)).ok).toBe(false);
			expect(others.asked).toEqual([`dns:${domain}`]);
			const own = readers({ txt: { [domain]: [[proofValue(TOKEN)]] } });
			expect((await checkDomain(domain, TOKEN, own)).method).toBe("dns");
		}
	});

	test("a customer's subdomain is proven on that name only", async () => {
		const domain = "ada.pages.dev";
		const allowed: boolean[] = [];
		const other: DomainReaders = {
			resolveTxt: () => Promise.resolve([]),
			fetchText: (_url, _accept, allowHost) => {
				allowed.push(
					allowHost(domain),
					allowHost(`www.${domain}`),
					allowHost("bob.pages.dev")
				);
				return Promise.reject(new Error("not found"));
			},
		};
		expect((await checkDomain(domain, TOKEN, other)).ok).toBe(false);
		expect(allowed).toEqual([true, false, false, true, false, false]);
		expect(proofPlaces(domain)).toEqual({
			dnsNames: [domain],
			homeUrls: [`https://${domain}/`],
		});
		const own = readers({ pages: { [`https://${domain}/`]: tag } });
		expect((await checkDomain(domain, TOKEN, own)).method).toBe("meta");
	});

	test("a reader that throws counts as not found", async () => {
		const failing: DomainReaders = {
			resolveTxt: () => Promise.reject(new Error("SERVFAIL")),
			fetchText: () => Promise.reject(new Error("timeout")),
		};
		expect(await checkDomain("acme.com", TOKEN, failing)).toEqual({
			ok: false,
			method: null,
		});
	});

	test("names the places that could not be read", async () => {
		const down: DomainReaders = {
			resolveTxt: () => Promise.resolve([]),
			fetchText: () => Promise.reject(new UnreadError("Preview timeout")),
		};
		expect(await checkDomain("acme.com", TOKEN, down)).toEqual({
			ok: false,
			method: null,
			unread: ["file", "meta"],
		});
		const noDns: DomainReaders = {
			resolveTxt: () =>
				Promise.reject(
					Object.assign(new Error("queryTxt ESERVFAIL"), { code: "ESERVFAIL" })
				),
			fetchText: () => Promise.reject(new Error("not found")),
		};
		expect((await checkDomain("acme.com", TOKEN, noDns)).unread).toEqual([
			"dns",
		]);
		expect((await checkDomain("pages.dev", TOKEN, noDns)).unread).toEqual([
			"dns",
		]);
	});

	test("a proof that is found counts, also when another place is down", async () => {
		const found: DomainReaders = {
			resolveTxt: () => Promise.reject(new UnreadError("timeout")),
			fetchText: () => Promise.resolve(TOKEN),
		};
		expect(await checkDomain("acme.com", TOKEN, found)).toEqual({
			ok: true,
			method: "file",
		});
	});
});

describe("nextState", () => {
	const now = new Date("2026-12-14T00:00:00Z");
	const found = { ok: true, method: "dns" } as const;
	const missing = { ok: false, method: null } as const;

	test("a find verifies and schedules the daily check", () => {
		expect(nextState({ status: "pending", failCount: 3 }, found, now)).toEqual({
			status: "verified",
			failCount: 0,
			nextCheckAt: new Date(now.getTime() + RECHECK_OK_MS),
		});
	});

	test("a pending or lapsed domain stays as it is on a miss, with no auto check", () => {
		expect(
			nextState({ status: "pending", failCount: 0 }, missing, now)
		).toEqual({ status: "pending", failCount: 1, nextCheckAt: null });
		expect(nextState({ status: "lapsed", failCount: 2 }, missing, now)).toEqual(
			{
				status: "lapsed",
				failCount: 3,
				nextCheckAt: null,
			}
		);
	});

	test("a verified domain keeps its badge for one miss and loses it on the next", () => {
		const first = nextState({ status: "verified", failCount: 0 }, missing, now);
		expect(first).toEqual({
			status: "verified",
			failCount: 1,
			nextCheckAt: new Date(now.getTime() + RECHECK_MISS_MS),
		});
		expect(
			nextState(
				{ status: "verified", failCount: MISSES_TO_LAPSE - 1 },
				missing,
				now
			)
		).toEqual({
			status: "lapsed",
			failCount: MISSES_TO_LAPSE,
			nextCheckAt: null,
		});
	});

	test("an outage of the place with the proof is no miss, for a week", () => {
		const down = { ok: false, method: null, unread: ["file" as const] };
		const current = {
			status: "verified",
			failCount: 1,
			lastOkAt: new Date(now.getTime() - UNREAD_GRACE_MS),
			method: "file",
		};
		expect(nextState(current, down, now)).toEqual({
			status: "verified",
			failCount: 1,
			nextCheckAt: new Date(now.getTime() + RECHECK_MISS_MS),
		});
		// After the week, or when the place with the proof did answer.
		const later = new Date(now.getTime() + 1);
		expect(nextState(current, down, later).status).toBe("lapsed");
		expect(nextState({ ...current, method: "dns" }, down, now).status).toBe(
			"lapsed"
		);
		expect(nextState({ ...current, status: "lapsed" }, down, now).status).toBe(
			"lapsed"
		);
	});
});
